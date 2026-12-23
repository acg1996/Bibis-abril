import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const BUCKET = 'hitos'
const MAX_SIDE = 1600

/** Reduce la foto antes de subirla: ocupa poco y se le quita la ubicación. */
async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo leer la foto')), 'image/jpeg', 0.8))
}

export async function uploadPhoto(file: File): Promise<string> {
  const path = `${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(path, await compress(file), { contentType: 'image/jpeg' })
  if (error) throw error
  return path
}

export const deletePhoto = async (path: string) => {
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) console.warn('No se pudo borrar la foto:', error)
}

/** Las fotos son privadas: se ven con un enlace temporal. */
export function usePhotoUrl(path: string | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    setUrl(null)
    if (path) {
      void supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
        .then(({ data }) => { if (active) setUrl(data?.signedUrl ?? null) })
    }
    return () => { active = false }
  }, [path])
  return url
}
