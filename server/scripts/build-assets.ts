/**
 * Regenera os fundos e pré-visualizações dos modelos integrados.
 * Uso: npm run assets
 */
import { regenerateBuiltInBackgrounds } from '../services/backgroundService.js'
import { writeTemplatePreview } from '../services/renderService.js'
import { buildDefaultEvent, createDefaultTemplates } from '../templates/defaultTemplates.js'

const now = new Date().toISOString()
await regenerateBuiltInBackgrounds()
const event = buildDefaultEvent(now)
for (const template of createDefaultTemplates(now)) {
  const url = await writeTemplatePreview(template, event)
  console.log(`Pré-visualização gerada: ${url}`)
}
console.log('Fundos e pré-visualizações atualizados.')
