import { describe, expect, it } from 'vitest'

import { getMusicFields } from '@/services/musicMetadata'

function fields(tags: Record<string, unknown>) {
  return Object.fromEntries(getMusicFields(JSON.stringify({ media: { track: [
    { '@type': 'General', ...tags },
    { '@type': 'Audio', Title: 'SoundHandler' },
  ] } })).map(field => [field.label, field.value]))
}

describe('music tags in file details', () => {
  it('preserves both inline and separate totals and shows only recorded dates', () => {
    expect(fields({
      Track: '밤하늘', Performer: '가수', Album: '하늘', Genre: 'Pop', Recorded_Date: '2020',
      Track_Position: '03/12', Part_Position: '2', Part_Position_Total: '3',
    })).toEqual({
      곡명: '밤하늘', 아티스트: '가수', 앨범: '하늘', 장르: 'Pop', 날짜: '2020',
      '트랙 번호': '03/12', '디스크 번호': '2/3',
    })
    expect(fields({ Album: 'Only Album', Encoded_Date: '2023-01-06' })).toEqual({ 앨범: 'Only Album' })
  })

  it('reads RIFF INFO artist and track aliases and recovers UTF-8 text', () => {
    const title = String.fromCharCode(...new TextEncoder().encode('노래'))
    expect(fields({ Format: 'Wave', Title: title, Director: '가수', Part_Position: '2/10' })).toEqual({
      곡명: '노래', 아티스트: '가수', '트랙 번호': '2/10',
    })
  })

  it('shows additional album tags and ignores technical tags and empty text', () => {
    expect(fields({ extra: { ALBUM: '모음집', ALBUM_ARTIST: 'Various Artists', DISC: '1/2' } })).toEqual({
      앨범: '모음집', '앨범 아티스트': 'Various Artists', '디스크 번호': '1/2',
    })
    expect(fields({ Title: '  ', Encoded_Library: 'LAME' })).toEqual({})
  })
})
