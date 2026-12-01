import type { GeneralTrack } from 'mediainfo.js'

import type { FileDetailField } from './fileDetails'

export function getPhotoFields(track?: GeneralTrack): FileDetailField[] {
  if (!track) return []
  const fields: FileDetailField[] = []
  const extra = (key: string): string => {
    const value = track.extra?.[key]
    if (typeof value === 'string') return value.trim()
    return typeof value === 'number' ? String(value) : ''
  }

  if (track.Recorded_Date) fields.push({ label: '촬영일', value: track.Recorded_Date })
  const make = track.Encoded_Hardware_CompanyName?.trim()
  const model = track.Encoded_Hardware_Model?.trim()
  const camera = make && model?.toLowerCase().startsWith(make.toLowerCase())
    ? model : [make, model].filter(Boolean).join(' ')
  if (camera) fields.push({ label: '카메라', value: camera })

  const lens = [extra('LensModel'), extra('LensZoomActualFocalLength_String')].filter(Boolean).join(' · ')
  if (lens) fields.push({ label: '렌즈', value: lens })

  const aperture = extra('IrisFNumber')
  const shutter = extra('ShutterSpeed_Time_String').replace(/ s$/, '초')
  const iso = extra('ISOSensitivity')
  const exposure = [aperture && `f/${aperture}`, shutter, iso && `ISO ${iso}`].filter(Boolean).join(' · ')
  if (exposure) fields.push({ label: '노출 설정', value: exposure })
  return fields
}
