import type { EntityId } from './entities'
import { t } from './i18n'

/** Qué es gratis y qué es de Bibis Plus. La base de datos aplica lo mismo: esto solo decide qué se enseña. */

const PLUS_ENTITIES: EntityId[] = ['medicine', 'temperature', 'symptom', 'growth', 'milestone', 'illness', 'medication', 'vaccine']

/** Añadir estos registros es de pago; verlos, corregirlos o borrarlos, no. */
export const isPlusEntity = (id: EntityId) => PLUS_ENTITIES.includes(id)

export type PlusFeature = 'alarm' | 'health' | 'milestones' | 'reports' | 'shopping' | 'personal' | 'babies'

/** En el orden en que se cuentan en la pantalla de Bibis Plus. */
export const PLUS_FEATURES: { id: PlusFeature; title: string; text: string }[] = [
  { id: 'alarm', title: t('Alarma de verdad'), text: t('Suena como un despertador cuando toca la toma, y la puedes poner para cualquiera de la familia.') },
  { id: 'health', title: t('Salud'), text: t('Episodios, temperatura, medicinas con aviso, vacunas y crecimiento con percentiles.') },
  { id: 'reports', title: t('Reportes en PDF'), text: t('Gráficas y resúmenes para enseñar en la consulta.') },
  { id: 'milestones', title: t('Hitos y álbum'), text: t('Sus primeras veces con foto, y un álbum listo para imprimir.') },
  { id: 'personal', title: t('A tu gusto'), text: t('Widgets en Inicio, colores y calendario personalizados.') },
  { id: 'shopping', title: t('Lista de la compra'), text: t('Compartida con toda la familia.') },
  { id: 'babies', title: t('Varios bebés'), text: t('Gemelos, hermanos... hasta seis en la misma cuenta.') },
]

export const featureOf = (id: EntityId): PlusFeature => id === 'milestone' ? 'milestones' : 'health'

export type PlanId = 'month' | 'year'

/** Precio en la web, con IVA. En Android manda el que diga Google Play. */
export const PLANS: Record<PlanId, { price: number; months: number }> = {
  month: { price: 2.99, months: 1 },
  year: { price: 19.99, months: 12 },
}
