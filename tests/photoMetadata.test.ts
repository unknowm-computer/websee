import { describe, expect, it } from 'vitest'

import { getPhotoFields } from '@/services/photoMetadata'

describe('photo details', () => {
  it('uses the recorded time and combines camera and exposure tags without repeating the make', () => {
    expect(getPhotoFields({
      '@type': 'General',
      Recorded_Date: '2025-06-17 14:15:16',
      Encoded_Hardware_CompanyName: 'Canon',
      Encoded_Hardware_Model: 'Canon EOS R6',
      extra: { ShutterSpeed_Time_String: '1/125 s', IrisFNumber: '2.8', ISOSensitivity: 640 },
    })).toEqual([
      { label: '촬영일', value: '2025-06-17 14:15:16' },
      { label: '카메라', value: 'Canon EOS R6' },
      { label: '노출 설정', value: 'f/2.8 · 1/125초 · ISO 640' },
    ])
  })

  it('omits unavailable fields and does not substitute file or encoding timestamps', () => {
    expect(getPhotoFields({ '@type': 'General', Encoded_Date: '2025-06-18 07:08:09' })).toEqual([])
    expect(getPhotoFields({ '@type': 'General', extra: { LensModel: 'Prime', ISOSensitivity: '100' } })).toEqual([
      { label: '렌즈', value: 'Prime' },
      { label: '노출 설정', value: 'ISO 100' },
    ])
  })
})
