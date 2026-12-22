import { supabase } from '../lib/supabase'
import { formatTime, isToday } from './dateHelpers'

export interface ReportData {
  period: 'weekly' | 'monthly' | 'total'
  totalFeedings: number
  totalMl: number
  avgDailyFeeding: number
  feedingsByType: Record<string, number>
  reportDate: string
}

/**
 * Genera un reporte basado en el periodo seleccionado
 */
export async function generateReport(period: 'weekly' | 'monthly' | 'total') {
  try {
    const now = new Date()
    
    // Determinar fecha de inicio según el periodo
    let startDate = new Date(now)
    if (period === 'weekly') {
      startDate.setDate(startDate.getDate() - 7)
    } else if (period === 'monthly') {
      startDate.setMonth(startDate.getMonth() - 1)
    }
    
    // Consultar todas las tomas de alimentación para este periodo
    const from = startDate.toISOString()
    const to = now.toISOString()
    
    const { data: feedings, error } = await supabase
      .from('feedings')
      .select('*')
      .gte('created_at', from)
      .lte('created_at', to)
      .order('created_at', { ascending: true })
    
    if (error) {
      throw new Error(`Error al consultar datos: ${error.message}`)
    }
    
    // Generar estadísticas
    const totalFeedings = feedings?.length || 0
    const totalMl = feedings?.reduce((sum, f) => sum + f.amount_ml, 0) || 0
    const avgDailyFeeding = totalFeedings > 0 ? Math.round(totalMl / (totalFeedings / 24)) : 0
    
    // Contar por tipo de leche
    const feedingsByType: Record<string, number> = {}
    
    if (feedings) {
      feedings.forEach(f => {
        if (!feedingsByType[f.milk_type]) {
          feedingsByType[f.milk_type] = 0
        }
        feedingsByType[f.milk_type]++
      })
    }
    
    // Generar contenido del reporte en formato texto
    let reportContent: string = `=== REPORTE DE ALIMENTACIÓN ===

Periodo: ${period === 'weekly' ? 'Semanal (7 días)' : period === 'monthly' ? 'Mensual (30 días)' : 'Total'}
Fecha de generación: ${new Date().toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}

📊 RESUMEN GENERAL
------------------
Total de tomas registradas: ${totalFeedings}
Volumen total consumido: ${totalMl} ml
Promedio diario estimado: ${avgDailyFeeding} ml

💧 DISTRIBUCIÓN POR TIPO DE LECHE
-----------------------------------`
    
    if (feedingsByType.Materna) {
      reportContent += `\n  🤱 Materna: ${feedingsByType.Materna} tomas`
    }
    if (feedingsByType.Formula) {
      reportContent += `\n  🍼 Fórmula: ${feedingsByType.Formula} tomas`
    }
    if (feedingsByType.Mezcla) {
      reportContent += `\n  🔄 Mezcla: ${feedingsByType.Mezcla} tomas`
    }
    
    reportContent += `

📋 HISTORIAL DE TOMAS (${period === 'weekly' ? 'últimos 7 días' : period === 'monthly' ? 'este mes' : 'todas las tomas'})
--------------------------------------------------------------`
    
    if (feedings) {
      feedings.forEach(f => {
        const timeString = formatTime(f.created_at)
        const isTodaysFeeding = isToday(new Date(f.created_at))
        const dateMarker = isTodaysFeeding ? '🆕' : ''
        reportContent += `\n${timeString} - ${f.amount_ml} ml (${f.milk_type}) ${dateMarker}`
      })
    }
    
    reportContent += `
=== FIN DEL REPORTE ===`
    
    // Devolver datos y contenido del reporte
    const reportData: ReportData = {
      period,
      totalFeedings,
      totalMl,
      avgDailyFeeding,
      feedingsByType,
      reportDate: new Date().toISOString()
    }
    
    console.log('📄 Reporte generado exitosamente:', reportData)
    return {
      data: reportData,
      content: reportContent,
      success: true
    }
  } catch (error) {
    console.error('❌ Error generando reporte:', error)
    throw new Error(`No se pudo generar el reporte: ${(error as Error).message}`)
  }
}
