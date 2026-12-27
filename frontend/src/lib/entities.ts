import type { BabyContextValue } from './baby'
import { SEXES } from '../components/BabyStart'
import type { Row, Table } from './db'
import { DIAPER_LABELS, SIDE_LABELS } from '../types'
import { isUpcoming, milestoneName, milestoneTime, pendingMilestones } from './milestones'
import { t } from './i18n'

export type EntityId = 'feeding' | 'breast' | 'vitamin' | 'diaper' | 'sleep' | 'bath' | 'medicine' | 'temperature' | 'symptom'
  | 'growth' | 'milestone' | 'illness' | 'medication' | 'appointment' | 'vaccine' | 'profile'

export interface Field {
  name: string
  label: string
  type: 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'choice' | 'select' | 'checkbox' | 'photo'
  required?: boolean
  min?: number
  max?: number
  options?: { value: string; label: string }[]
  /** Textos ya preparados, por grupos. `at` es la fecha que les corresponde. */
  suggestions?: { label: string; options: { value: string; at: string }[] }[]
  hint?: string
  placeholder?: string
  /** Valor inicial al crear: "now" es la fecha u hora actual. */
  initial?: unknown
  /** No admite fechas futuras. */
  past?: boolean
}

export interface Entity {
  table: Table
  title: string
  fields: Field[]
  /** Valores que se añaden solo al crear. */
  fixed?: Row
  /** Fecha de inicio y de fin, para comprobar el orden. */
  range?: [string, string]
}

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }))
const notes: Field = { name: 'notes', label: t('Notas'), type: 'textarea' }
const at = (name = 'started_at', label = t('Hora')): Field =>
  ({ name, label, type: 'datetime', required: true, initial: 'now', past: true })
const until = (label: string): Field =>
  ({ name: 'ended_at', label, type: 'datetime', past: true, hint: t('Déjalo vacío si sigue en curso.') })

type EntityContext = Pick<BabyContextValue, 'data' | 'parents' | 'openIllness'>

/** Define cada formulario de la app: qué se guarda, dónde y con qué campos. */
export function getEntity(id: EntityId, { data, parents, openIllness }: EntityContext): Entity {
  const illness: Field = {
    name: 'illness_id', label: t('Relacionado con'), type: 'select', initial: openIllness?.id,
    options: data.illnesses.map(i => ({ value: i.id, label: i.title })),
  }
  switch (id) {
    case 'feeding': return {
      table: 'feedings', title: t('Biberón'),
      fields: [
        { name: 'amount_ml', label: t('Cantidad (ml)'), type: 'number', required: true, min: 1, max: 500 },
        { name: 'milk_type', label: t('Tipo de leche'), type: 'choice', required: true, options: [
          { value: 'Materna', label: t('Materna') }, { value: 'Formula', label: t('Fórmula') }, { value: 'Mezcla', label: t('Mezcla') }] },
        at('created_at'),
        { name: 'interval_minutes', label: t('Intervalo hasta la próxima (min)'), type: 'number', required: true, min: 15, max: 1440 },
        notes,
      ],
    }
    case 'breast': return {
      table: 'feedings', title: t('Pecho'), range: ['created_at', 'ended_at'],
      fixed: { milk_type: 'Pecho', amount_ml: 0, interval_minutes: data.settings.interval_minutes },
      fields: [
        { name: 'side', label: t('Lado'), type: 'choice', required: true, options: options(SIDE_LABELS) },
        at('created_at', t('Empieza')), until(t('Termina')), notes,
      ],
    }
    case 'vitamin': return { table: 'vitamin_d', title: t('Vitamina D'), fixed: { took: true }, fields: [at('created_at')] }
    case 'diaper': return {
      table: 'events', title: t('Pañal'), fixed: { kind: 'diaper' },
      fields: [{ name: 'detail', label: t('Qué había'), type: 'choice', required: true, initial: 'Pis', options: options(DIAPER_LABELS) }, at(), notes],
    }
    case 'sleep': return {
      table: 'events', title: t('Sueño'), fixed: { kind: 'sleep' }, range: ['started_at', 'ended_at'],
      fields: [at('started_at', t('Se duerme')), until(t('Se despierta')), notes],
    }
    case 'bath': return { table: 'events', title: t('Baño'), fixed: { kind: 'bath' }, fields: [at('started_at', t('Cuándo')), notes] }
    case 'medicine': return {
      table: 'events', title: t('Dosis de medicina'), fixed: { kind: 'medicine' },
      fields: [
        { name: 'medication_id', label: t('Medicina'), type: 'select', required: true, options: data.medications.map(m => ({ value: m.id, label: m.name })) },
        { name: 'detail', label: t('Cantidad dada'), type: 'text', placeholder: t('Ej: 2,5 ml') }, at(), illness, notes,
      ],
    }
    case 'temperature': return {
      table: 'events', title: t('Temperatura'), fixed: { kind: 'temperature' },
      fields: [{ name: 'temperature', label: t('Temperatura (°C)'), type: 'number', required: true, min: 30, max: 45 }, at(), illness, notes],
    }
    case 'symptom': return {
      table: 'events', title: t('Síntoma'), fixed: { kind: 'symptom' },
      fields: [{ name: 'detail', label: t('Qué le pasa'), type: 'text', required: true, placeholder: t('Ej: tos, vómito, mocos') }, at(), illness, notes],
    }
    case 'growth': return {
      table: 'events', title: t('Medidas'), fixed: { kind: 'growth' },
      fields: [
        { name: 'weight_kg', label: t('Peso (kg)'), type: 'number', min: 0.5, max: 40 },
        { name: 'height_cm', label: t('Altura (cm)'), type: 'number', min: 20, max: 150 },
        { name: 'head_cm', label: t('Perímetro de la cabeza (cm)'), type: 'number', min: 20, max: 70 },
        at('started_at', t('Fecha')), notes,
      ],
    }
    case 'milestone': return {
      table: 'events', title: t('Hito'), fixed: { kind: 'milestone' },
      fields: [
        { name: 'detail', label: t('Qué ha pasado'), type: 'text', required: true, placeholder: t('Ej: primera sonrisa'),
          suggestions: pendingMilestones(data.events, data.profile?.birth_date).map(({ label, ideas }) => ({
            label, options: ideas.filter(idea => !isUpcoming(idea)).map(idea => ({ value: milestoneName(idea.name), at: milestoneTime(idea) })),
          })).filter(group => group.options.length > 0) },
        at('started_at', t('Cuándo')), { name: 'photo_path', label: t('Foto'), type: 'photo' }, notes,
      ],
    }
    case 'illness': return {
      table: 'illnesses', title: t('Enfermedad'), range: ['started_on', 'ended_on'],
      fields: [
        { name: 'title', label: t('Qué tiene'), type: 'text', required: true, placeholder: t('Ej: resfriado, fiebre') },
        { name: 'started_on', label: t('Desde'), type: 'date', required: true, initial: 'now', past: true },
        { name: 'ended_on', label: t('Hasta'), type: 'date', past: true, hint: t('Al poner la fecha, sus medicinas dejan de salir en Inicio.') },
        notes,
      ],
    }
    case 'medication': return {
      table: 'medications', title: t('Medicina'),
      fields: [
        { name: 'name', label: t('Nombre'), type: 'text', required: true },
        { name: 'dose', label: t('Dosis indicada por el pediatra'), type: 'text', placeholder: t('Ej: 2,5 ml') },
        { name: 'interval_hours', label: t('Cada cuántas horas'), type: 'number', min: 0.5, max: 168, hint: t('Sirve para avisaros si se intenta apuntar antes de tiempo.') },
        { name: 'remind', label: t('Avisar en el móvil cuando pasen esas horas'), type: 'checkbox', initial: false },
        { name: 'ends_on', label: t('Último día del tratamiento'), type: 'date' },
        illness,
        { name: 'active', label: t('Mostrar en Inicio'), type: 'checkbox', initial: true },
        notes,
      ],
    }
    case 'appointment': return {
      table: 'appointments', title: t('Cita'),
      fields: [
        { name: 'title', label: t('Qué es'), type: 'text', required: true, placeholder: t('Ej: revisión con la pediatra') },
        { name: 'starts_at', label: t('Cuándo'), type: 'datetime', required: true },
        { name: 'place', label: t('Dónde'), type: 'text' },
        { name: 'parent_id', label: t('Quién va'), type: 'select', options: parents.map(p => ({ value: p.user_id, label: p.name })) },
        illness,
        { name: 'questions', label: t('Preguntas para la consulta'), type: 'textarea', placeholder: t('Una por línea') },
        { name: 'outcome', label: t('Qué nos han dicho'), type: 'textarea' }, notes,
      ],
    }
    case 'vaccine': return {
      table: 'vaccines', title: t('Vacuna'),
      fields: [
        { name: 'name', label: t('Vacuna'), type: 'text', required: true },
        { name: 'due_on', label: t('Cuándo toca'), type: 'date' },
        { name: 'given_on', label: t('Puesta el'), type: 'date', past: true }, notes,
      ],
    }
    case 'profile': return {
      table: 'babies', title: t('Ficha del bebé'),
      fields: [
        { name: 'birth_date', label: t('Fecha de nacimiento'), type: 'date', past: true },
        { name: 'sex', label: t('Para las curvas de crecimiento'), type: 'choice', options: [...SEXES] },
        { name: 'blood_type', label: t('Grupo sanguíneo'), type: 'text' },
        { name: 'allergies', label: t('Alergias'), type: 'textarea' },
        { name: 'conditions', label: t('Enfermedades o avisos importantes'), type: 'textarea' },
        { name: 'contacts', label: t('Teléfonos'), type: 'textarea', placeholder: t('Uno por línea. Ej: Pediatra 600 000 000') },
      ],
    }
  }
}
