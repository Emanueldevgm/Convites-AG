fn simplify_windows_path(path: std::path::PathBuf) -> std::path::PathBuf {
  let text = path.to_string_lossy();
  if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
    return std::path::PathBuf::from(format!(r"\\{rest}"));
  }
  if let Some(rest) = text.strip_prefix(r"\\?\") {
    return std::path::PathBuf::from(rest);
  }
  path
}

fn write_desktop_log(log_path: &std::path::Path, message: &str) {
  use std::io::Write;
  if let Ok(mut file) = std::fs::OpenOptions::new()
    .create(true)
    .append(true)
    .open(log_path)
  {
    let millis = std::time::SystemTime::now()
      .duration_since(std::time::UNIX_EPOCH)
      .map(|d| d.as_millis().to_string())
      .unwrap_or_else(|_| "0".to_string());
    let _ = writeln!(file, "[{millis}] {message}");
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  use tauri::Manager;
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
      }
    }))
    .setup(|app| {
      use std::{
        net::TcpStream,
        path::PathBuf,
        process::{Child, Command, Stdio},
        sync::{Arc, Mutex},
        thread,
        time::{Duration, Instant},
      };

      let app_handle = app.handle().clone();
      let app_dir = simplify_windows_path(
        app_handle
          .path()
          .app_data_dir()
          .unwrap_or_else(|_| std::env::temp_dir().join("Convites-Manuel-Joelma")),
      );
      let storage_dir = app_dir.join("storage");
      let public_dir = app_dir.join("public");
      std::fs::create_dir_all(&storage_dir).ok();
      std::fs::create_dir_all(&public_dir).ok();

      let desktop_log = app_dir.join("desktop.log");

      let resource_dir = simplify_windows_path(
        app_handle
          .path()
          .resource_dir()
          .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default()),
      );
      // O Tauri preserva a estrutura de origem: src-tauri/resources/* -> <resource_dir>/resources/*
      let bundled_root = simplify_windows_path(resource_dir.join("resources"));

      let app_root: PathBuf = if cfg!(debug_assertions) {
        std::env::current_dir().unwrap_or_default()
      } else {
        bundled_root.clone()
      };

      let node = if cfg!(debug_assertions) {
        PathBuf::from("node")
      } else {
        simplify_windows_path(bundled_root.join("runtime").join("node.exe"))
      };

      let server_script = if cfg!(debug_assertions) {
        simplify_windows_path(app_root.join("dist-server").join("index.js"))
      } else {
        simplify_windows_path(bundled_root.join("dist-server").join("index.js"))
      };

      write_desktop_log(&desktop_log, &format!("resource_dir={resource_dir:?}"));
      write_desktop_log(
        &desktop_log,
        &format!("app_root={app_root:?} node={node:?} server_script={server_script:?}"),
      );
      write_desktop_log(
        &desktop_log,
        &format!(
          "node_exists={} server_exists={}",
          node.exists(),
          server_script.exists()
        ),
      );

      let mut configured_app_url = std::env::var("APP_URL")
        .ok()
        .map(|value| value.trim().trim_end_matches('/').to_string())
        .filter(|value| !value.is_empty());

      // Configuração opcional em %APPDATA%\com.manueljoelma.convites\config.json
      // Ex.: { "appUrl": "http://192.168.8.36:8787" } para QR Codes apontarem para a versão web.
      if configured_app_url.is_none() {
        if let Ok(content) = std::fs::read_to_string(app_dir.join("config.json")) {
          if let Ok(value) = serde_json::from_str::<serde_json::Value>(&content) {
            configured_app_url = value
              .get("appUrl")
              .and_then(|entry| entry.as_str())
              .map(|text| text.trim().trim_end_matches('/').to_string())
              .filter(|text| !text.is_empty());
          }
        }
      }
      let app_url = configured_app_url.unwrap_or_else(|| "http://localhost:8791".to_string());
      write_desktop_log(&desktop_log, &format!("APP_URL dos QR Codes: {app_url}"));

      let addr: std::net::SocketAddr = "127.0.0.1:8791".parse().expect("endereço válido");
      let server_already_running =
        TcpStream::connect_timeout(&addr, Duration::from_millis(150)).is_ok();
      let mut child: Option<Child> = None;

      if server_already_running {
        write_desktop_log(
          &desktop_log,
          "Servidor local já está disponível na porta 8791; a reutilizar.",
        );
      } else {
        let server_log_path = app_dir.join("server.log");
        let server_log_out = std::fs::File::create(&server_log_path).ok();
        let server_log_err = server_log_out.as_ref().and_then(|file| file.try_clone().ok());

        let mut command = Command::new(&node);
        command
          .arg(&server_script)
          .arg("--prod")
          .env("PORT", "8791")
          .env("APP_URL", &app_url)
          .env("STORAGE_DIR", &storage_dir)
          .env("PUBLIC_DIR", &public_dir)
          .env("APP_ROOT", &app_root)
          .stdout(server_log_out.map(Stdio::from).unwrap_or_else(Stdio::null))
          .stderr(server_log_err.map(Stdio::from).unwrap_or_else(Stdio::null));

        match command.spawn() {
          Ok(spawned) => {
            write_desktop_log(
              &desktop_log,
              &format!("Servidor offline iniciado (pid {}).", spawned.id()),
            );
            child = Some(spawned);
          }
          Err(error) => {
            write_desktop_log(
              &desktop_log,
              &format!("Falha ao iniciar servidor offline: {error}"),
            );
          }
        }
      }

      let child_state = Arc::new(Mutex::new(child));
      app_handle.manage(child_state);

      let app_handle_for_thread = app_handle.clone();
      let desktop_log_for_thread = desktop_log.clone();
      thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(30);
        while Instant::now() < deadline {
          if TcpStream::connect_timeout(
            &"127.0.0.1:8791".parse().expect("endereço válido"),
            Duration::from_millis(200),
          )
          .is_ok()
          {
            if let Some(window) = app_handle_for_thread.get_webview_window("main") {
              let _ = window.eval("window.location.replace('http://localhost:8791')");
              let _ = window.show();
              let _ = window.set_focus();
            }
            write_desktop_log(
              &desktop_log_for_thread,
              "Servidor offline disponível na porta 8791.",
            );
            return;
          }
          thread::sleep(Duration::from_millis(120));
        }
        write_desktop_log(
          &desktop_log_for_thread,
          "Servidor offline não respondeu na porta 8791.",
        );
      });

      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("erro ao iniciar aplicação Tauri");

  app.run(|app_handle, event| {
    if let tauri::RunEvent::Exit = event {
      if let Some(state) =
        app_handle.try_state::<std::sync::Arc<std::sync::Mutex<Option<std::process::Child>>>>()
      {
        if let Ok(mut guard) = state.lock() {
          if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
            write_desktop_log(
              &app_handle
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir())
                .join("desktop.log"),
              "Servidor offline encerrado.",
            );
          }
        }
      }
    }
  });
}
