import {
  forwardRef,
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Info,
  Loader2,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import type { GuestStatus, InvitationStatus } from '../../shared/types'
import { GUEST_STATUS_LABELS, INVITATION_STATUS_LABELS } from '../../shared/types'

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}

/* ------------------------------------------------------------------ */
/* Spinner / Button                                                    */
/* ------------------------------------------------------------------ */

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin', className)} aria-hidden="true" />
}

type ButtonVariant = 'primary' | 'gold' | 'outline' | 'ghost' | 'danger' | 'subtle' | 'dangerOutline'
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: LucideIcon
  iconRight?: LucideIcon
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-wine text-white shadow-sm hover:bg-wine-dark active:bg-wine-deeper',
  gold: 'bg-gold text-white shadow-sm hover:bg-gold-dark active:bg-gold-dark',
  outline: 'border border-line bg-white text-ink hover:border-gold hover:text-wine',
  ghost: 'text-ink-soft hover:bg-wine-50 hover:text-wine',
  danger: 'bg-danger text-white shadow-sm hover:bg-danger/90',
  dangerOutline: 'border border-danger/25 bg-white text-danger hover:border-danger/50 hover:bg-danger-50',
  subtle: 'bg-wine-50 text-wine hover:bg-wine-100',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  // Em telemóvel os alvos têm pelo menos 40–44 px de altura; no desktop mantêm-se compactos.
  sm: 'h-10 gap-1.5 rounded-lg px-3.5 text-[13px] sm:h-9 sm:px-3',
  md: 'h-11 gap-2 rounded-xl px-4 text-sm sm:h-10',
  lg: 'h-12 gap-2 rounded-xl px-6 text-[15px]',
  icon: 'h-10 w-10 rounded-lg p-0 sm:h-9 sm:w-9',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading = false, icon: Icon, iconRight: IconRight, children, disabled, type, ...rest },
  ref,
) {
  const iconSize = size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]'
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Spinner className={cn(iconSize, 'shrink-0')} />
      ) : Icon ? (
        <Icon className={cn(iconSize, 'shrink-0')} aria-hidden="true" />
      ) : null}
      {children}
      {IconRight && !loading ? <IconRight className={cn(iconSize, 'shrink-0')} aria-hidden="true" /> : null}
    </button>
  )
})

/* ------------------------------------------------------------------ */
/* Form controls                                                       */
/* ------------------------------------------------------------------ */

const CONTROL_BASE =
  'w-full rounded-xl border border-line bg-white text-[16px] text-ink placeholder:text-ink-muted/60 transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/25 disabled:cursor-not-allowed disabled:bg-cream disabled:text-ink-muted sm:text-sm'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, invalid, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cn(CONTROL_BASE, 'h-11 px-3.5 sm:h-10', invalid && 'border-danger/60 focus:border-danger focus:ring-danger/20', className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
})

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid, rows = 3, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(CONTROL_BASE, 'min-h-[80px] resize-y px-3.5 py-2.5 leading-relaxed', invalid && 'border-danger/60', className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
})

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, children, invalid, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        className={cn(CONTROL_BASE, 'h-11 appearance-none pl-3.5 pr-9 sm:h-10', invalid && 'border-danger/60', className)}
        aria-invalid={invalid || undefined}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
    </div>
  )
})

export interface FieldProps {
  label?: ReactNode
  htmlFor?: string
  hint?: ReactNode
  error?: string | null
  required?: boolean
  optional?: boolean
  className?: string
  children: ReactNode
}

export function Field({ label, htmlFor, hint, error, required, optional, className, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-3 text-[13px] font-medium text-ink">
          <span>
            {label}
            {required ? <span className="ml-0.5 text-wine">*</span> : null}
            {optional ? <span className="ml-1.5 text-[11px] font-normal text-ink-muted">(opcional)</span> : null}
          </span>
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs leading-relaxed text-ink-muted">{hint}</p>
      ) : null}
    </div>
  )
}

export function Checkbox({
  label,
  description,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; description?: ReactNode }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm text-ink', className)}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-line" {...rest} />
      {label || description ? (
        <span className="min-w-0 leading-snug">
          {label ? <span className="font-medium">{label}</span> : null}
          {description ? <span className="block text-xs text-ink-muted">{description}</span> : null}
        </span>
      ) : null}
    </label>
  )
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Card({
  children,
  className,
  as: Tag = 'div',
}: {
  children?: ReactNode
  className?: string
  as?: 'div' | 'section' | 'article' | 'li'
}) {
  return <Tag className={cn('rounded-2xl border border-line/80 bg-white shadow-card', className)}>{children}</Tag>
}

export function CardHeader({
  title,
  description,
  actions,
  icon: Icon,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  icon?: LucideIcon
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col items-start justify-between gap-3 border-b border-line/70 px-4 py-4 sm:flex-row sm:items-center sm:px-5', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-dark">
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className="break-words font-display text-xl font-semibold leading-tight text-ink">{title}</h2>
          {description ? <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2 max-sm:max-w-full">{actions}</div> : null}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Badges                                                              */
/* ------------------------------------------------------------------ */

export type BadgeTone = 'neutral' | 'wine' | 'gold' | 'success' | 'danger' | 'warn' | 'info'

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-cream text-ink-soft border-line',
  wine: 'bg-wine-50 text-wine border-wine-100',
  gold: 'bg-gold-50 text-gold-dark border-gold-pale',
  success: 'bg-success-50 text-success border-success-100',
  danger: 'bg-danger-50 text-danger border-danger-100',
  warn: 'bg-warn-50 text-warn border-warn-100',
  info: 'bg-info-50 text-info border-info-100',
}

const BADGE_DOTS: Record<BadgeTone, string> = {
  neutral: 'bg-ink-muted',
  wine: 'bg-wine',
  gold: 'bg-gold',
  success: 'bg-success',
  danger: 'bg-danger',
  warn: 'bg-warn',
  info: 'bg-info',
}

export function Badge({
  tone = 'neutral',
  children,
  dot = false,
  className,
}: {
  tone?: BadgeTone
  children: ReactNode
  dot?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-5',
        BADGE_TONES[tone],
        className,
      )}
    >
      {dot ? <span className={cn('h-1.5 w-1.5 rounded-full', BADGE_DOTS[tone])} aria-hidden="true" /> : null}
      {children}
    </span>
  )
}

const GUEST_STATUS_TONES: Record<GuestStatus, BadgeTone> = {
  pending: 'neutral',
  invitation_generated: 'info',
  validated: 'success',
  cancelled: 'danger',
}

export function GuestStatusBadge({ status }: { status: GuestStatus }) {
  return (
    <Badge tone={GUEST_STATUS_TONES[status]} dot>
      {GUEST_STATUS_LABELS[status]}
    </Badge>
  )
}

const INVITATION_STATUS_TONES: Record<InvitationStatus, BadgeTone> = {
  active: 'gold',
  used: 'success',
  cancelled: 'danger',
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  return (
    <Badge tone={INVITATION_STATUS_TONES[status]} dot>
      {INVITATION_STATUS_LABELS[status]}
    </Badge>
  )
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full'

const MODAL_SIZES: Record<ModalSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  full: 'sm:max-w-6xl',
}

export interface ModalProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: ModalSize
  icon?: LucideIcon
  closeOnBackdrop?: boolean
  hideClose?: boolean
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  icon: Icon,
  closeOnBackdrop = true,
  hideClose = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4" role="presentation">
      <div
        className="absolute inset-0 animate-fade-in bg-wine-deeper/50 backdrop-blur-[2px]"
        onClick={closeOnBackdrop ? onClose : undefined}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Janela de diálogo'}
        className={cn(
          'relative z-10 flex max-h-[92svh] w-full animate-slide-up flex-col overflow-hidden rounded-t-3xl bg-white shadow-lift supports-[height:100dvh]:max-h-[92dvh] sm:animate-fade-in sm:rounded-2xl',
          MODAL_SIZES[size],
        )}
      >
        {/* Pega visual (bottom sheet em telemóvel) */}
        <span className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden="true" />
        {title || !hideClose ? (
          <div className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
            <div className="flex min-w-0 items-start gap-3">
              {Icon ? (
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-wine-50 text-wine">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
              ) : null}
              <div className="min-w-0">
                {title ? (
                  <h2 className="break-words font-display text-[21px] font-semibold leading-tight text-ink sm:text-[22px]">
                    {title}
                  </h2>
                ) : null}
                {description ? (
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">{description}</p>
                ) : null}
              </div>
            </div>
            {!hideClose ? (
              <button
                type="button"
                onClick={onClose}
                className="-mr-1.5 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted transition hover:bg-cream hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-9 sm:w-9"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer ? (
          <div className="border-t border-line/70 bg-cream/50 px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
            <div className="modal-footer flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
              {footer}
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description?: ReactNode
  children?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary' | 'gold'
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const Icon = tone === 'danger' ? AlertTriangle : Info
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      icon={Icon}
      closeOnBackdrop={!loading}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : tone === 'gold' ? 'gold' : 'primary'}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {description ? <p className="text-sm leading-relaxed text-ink-soft">{description}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Page / layout helpers                                               */
/* ------------------------------------------------------------------ */

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="label-caps mb-1.5 text-gold-dark">{eyebrow}</p> : null}
        <h1 className="break-words font-display text-[28px] font-semibold leading-[1.1] tracking-tight text-ink sm:text-4xl">
          {title}
        </h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{subtitle}</p> : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>a]:flex-1 max-sm:[&>button]:flex-1">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'wine',
  loading = false,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon: LucideIcon
  tone?: 'wine' | 'gold' | 'success' | 'info' | 'neutral' | 'danger'
  loading?: boolean
}) {
  const tones: Record<string, string> = {
    wine: 'bg-wine-50 text-wine',
    gold: 'bg-gold-50 text-gold-dark',
    success: 'bg-success-50 text-success',
    info: 'bg-info-50 text-info',
    neutral: 'bg-cream text-ink-soft',
    danger: 'bg-danger-50 text-danger',
  }
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps">{label}</p>
          <p className="mt-2 font-display text-[32px] font-semibold leading-none text-ink sm:text-4xl">
            {loading ? <span className="inline-block h-8 w-14 animate-pulse rounded-lg bg-cream-dark" /> : value}
          </p>
          {hint ? <p className="mt-2 text-xs leading-snug text-ink-muted">{hint}</p> : null}
        </div>
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
    </Card>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cream text-gold-dark">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <h3 className="mt-4 font-display text-xl font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
  action,
}: {
  tone?: 'info' | 'success' | 'warn' | 'danger'
  title?: ReactNode
  children?: ReactNode
  className?: string
  action?: ReactNode
}) {
  const config = {
    info: { wrap: 'border-info-100 bg-info-50 text-info', Icon: Info },
    success: { wrap: 'border-success-100 bg-success-50 text-success', Icon: CheckCircle2 },
    warn: { wrap: 'border-warn-100 bg-warn-50 text-warn', Icon: AlertTriangle },
    danger: { wrap: 'border-danger-100 bg-danger-50 text-danger', Icon: XCircle },
  }[tone]
  const Icon = config.Icon
  return (
    <div className={cn('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', config.wrap, className)}>
      <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 leading-relaxed">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5 text-ink-soft' : 'text-ink-soft'}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <div
      className={cn('h-2 w-full overflow-hidden rounded-full bg-cream-dark', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-wine via-wine-light to-gold transition-[width] duration-500"
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('gold-rule w-full', className)} aria-hidden="true" />
}

/** Tabela responsiva: no telemóvel as linhas passam a cartões (data-label). */
export function TableWrap({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('scroll-slim overflow-x-auto', className)}>{children}</div>
}
