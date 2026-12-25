import type { BabyContextValue } from './baby'
import type { Row, Table } from './db'
import { isUpcoming, milestoneTime, pendingMilestones } from './milestones'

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

const options = (...values: string[]) => values.map(value => ({ value, label: value }))
const notes: Field = { name: 'notes', label: 'Notas', type: 'textarea' }
const at = (name = 'started_at', label = 'Hora'): Field =>
  ({ name, label, type: 'datetime', required: true, initial: 'now', past: true })
const until = (label: string): Field =>
  ({ name: 'ended_at', label, type: 'datetime', past: true, hint: 'Déjalo vacío si sigue en curso.' })

type EntityContext = Pick<BabyContextValue, 'data' | 'parents' | 'openIllness'>

/** Define cada formulario de la app: qué se guarda, dónde y con qué campos. */
export function getEntity(id: EntityId, { data, parents, openIllness }: EntityContext): Entity {
  const illness: Field = {
    name: 'illness_id', label: 'Relacionado con', type: 'select', initial: openIllness?.id,
    options: data.illnesses.map(i => ({ value: i.id, label: i.title })),
  }
  switch (id) {
    case 'feeding': return {
      table: 'feedings', title: 'Biberón',
      fields: [
        { name: 'amount_ml', label: 'Cantidad (ml)', type: 'number', required: true, min: 1, max: 500 },
        { name: 'milk_type', label: 'Tipo de leche', type: 'choice', required: true, options: [
          { value: 'Materna', label: 'Materna' }, { value: 'Formula', label: 'Fórmula' }, { value: 'Mezcla', label: 'Mezcla' }] },
        at('created_at'),
        { name: 'interval_minutes', label: 'Intervalo hasta la próxima (min)', type: 'number', required: true, min: 15, max: 1440 },
        notes,
      ],
    }
    case 'breast': return {
      table: 'feedings', title: 'Pecho', range: ['created_at', 'ended_at'],
      fixed: { milk_type: 'Pecho', amount_ml: 0, interval_minutes: data.settings?.interval_minutes ?? null },
      fields: [
        { name: 'side', label: 'Lado', type: 'choice', required: true, options: options('Izquierdo', 'Derecho', 'Ambos') },
        at('created_at', 'Empieza'), until('Termina'), notes,
      ],
    }
    case 'vitamin': return { table: 'vitamin_d', title: 'Vitamina D', fixed: { took: true }, fields: [at('created_at')] }
    case 'diaper': return {
      table: 'events', title: 'Pañal', fixed: { kind: 'diaper' },
      fields: [{ name: 'detail', label: 'Qué había', type: 'choice', required: true, initial: 'Pis', options: options('Pis', 'Caca', 'Pis y caca') }, at(), notes],
    }
    case 'sleep': return {
      table: 'events', title: 'Sueño', fixed: { kind: 'sleep' }, range: ['started_at', 'ended_at'],
      fields: [at('started_at', 'Se duerme'), until('Se despierta'), notes],
    }
    case 'bath': return { table: 'events', title: 'Baño', fixed: { kind: 'bath' }, fields: [at('started_at', 'Cuándo'), notes] }
    case 'medicine': return {
      table: 'events', title: 'Dosis de medicina', fixed: { kind: 'medicine' },
      fields: [
        { name: 'medication_id', label: 'Medicina', type: 'select', required: true, options: data.medications.map(m => ({ value: m.id, label: m.name })) },
        { name: 'detail', label: 'Cantidad dada', type: 'text', placeholder: 'Ej: 2,5 ml' }, at(), illness, notes,
      ],
    }
    case 'temperature': return {
      table: 'events', title: 'Temperatura', fixed: { kind: 'temperature' },
      fields: [{ name: 'temperature', label: 'Temperatura (°C)', type: 'number', required: true, min: 30, max: 45 }, at(), illness, notes],
    }
    case 'symptom': return {
      table: 'events', title: 'Síntoma', fixed: { kind: 'symptom' },
      fields: [{ name: 'detail', label: 'Qué le pasa', type: 'text', required: true, placeholder: 'Ej: tos, vómito, mocos' }, at(), illness, notes],
    }
    case 'growth': return {
      table: 'events', title: 'Medidas', fixed: { kind: 'growth' },
      fields: [
        { name: 'weight_kg', label: 'Peso (kg)', type: 'number', min: 0.5, max: 40 },
        { name: 'height_cm', label: 'Altura (cm)', type: 'number', min: 20, max: 150 },
        { name: 'head_cm', label: 'Perímetro de la cabeza (cm)', type: 'number', min: 20, max: 70 },
        at('started_at', 'Fecha'), notes,
      ],
    }
    case 'milestone': return {
      table: 'events', title: 'Hito', fixed: { kind: 'milestone' },
      fields: [
        { name: 'detail', label: 'Qué ha pasado', type: 'text', required: true, placeholder: 'Ej: primera sonrisa',
          suggestions: pendingMilestones(data.events, data.profile?.birth_date).map(({ label, ideas }) => ({
            label, options: ideas.filter(idea => !isUpcoming(idea)).map(idea => ({ value: idea.name, at: milestoneTime(idea) })),
          })).filter(group => group.options.length > 0) },
        at('started_at', 'Cuándo'), { name: 'photo_path', label: 'Foto', type: 'photo' }, notes,
      ],
    }
    case 'illness': return {
      table: 'illnesses', title: 'Está mala', range: ['started_on', 'ended_on'],
      fields: [
        { name: 'title', label: 'Qué tiene', type: 'text', required: true, placeholder: 'Ej: resfriado, fiebre' },
        { name: 'started_on', label: 'Desde', type: 'date', required: true, initial: 'now', past: true },
        { name: 'ended_on', label: 'Hasta', type: 'date', past: true, hint: 'Al poner la fecha, sus medicinas dejan de salir en Inicio.' },
        notes,
      ],
    }
    case 'medication': return {
      table: 'medications', title: 'Medicina',
      fields: [
        { name: 'name', label: 'Nombre', type: 'text', required: true },
        { name: 'dose', label: 'Dosis indicada por el pediatra', type: 'text', placeholder: 'Ej: 2,5 ml' },
        { name: 'interval_hours', label: 'Cada cuántas horas', type: 'number', min: 0.5, max: 168, hint: 'Sirve para avisaros si se intenta apuntar antes de tiempo.' },
        { name: 'remind', label: 'Avisar en el móvil cuando pasen esas horas', type: 'checkbox', initial: false },
        { name: 'ends_on', label: 'Último día del tratamiento', type: 'date' },
        illness,
        { name: 'active', label: 'Mostrar en Inicio', type: 'checkbox', initial: true },
        notes,
      ],
    }
    case 'appointment': return {
      table: 'appointments', title: 'Cita',
      fields: [
        { name: 'title', label: 'Qué es', type: 'text', required: true, placeholder: 'Ej: revisión con la pediatra' },
        { name: 'starts_at', label: 'Cuándo', type: 'datetime', required: true },
        { name: 'place', label: 'Dónde', type: 'text' },
        { name: 'parent_id', label: 'Quién la lleva', type: 'select', options: parents.map(p => ({ value: p.user_id, label: p.name })) },
        illness,
        { name: 'questions', label: 'Preguntas para la consulta', type: 'textarea', placeholder: 'Una por línea' },
        { name: 'outcome', label: 'Qué nos han dicho', type: 'textarea' }, notes,
      ],
    }
    case 'vaccine': return {
      table: 'vaccines', title: 'Vacuna',
      fields: [
        { name: 'name', label: 'Vacuna', type: 'text', required: true },
        { name: 'due_on', label: 'Cuándo toca', type: 'date' },
        { name: 'given_on', label: 'Puesta el', type: 'date', past: true }, notes,
      ],
    }
    case 'profile': return {
      table: 'baby_profile', title: 'Ficha del bebé',
      fields: [
        { name: 'birth_date', label: 'Fecha de nacimiento', type: 'date', past: true },
        { name: 'blood_type', label: 'Grupo sanguíneo', type: 'text' },
        { name: 'allergies', label: 'Alergias', type: 'textarea' },
        { name: 'conditions', label: 'Enfermedades o avisos importantes', type: 'textarea' },
        { name: 'contacts', label: 'Teléfonos', type: 'textarea', placeholder: 'Uno por línea. Ej: Pediatra 600 000 000' },
      ],
    }
  }
}
