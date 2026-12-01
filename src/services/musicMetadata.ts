import type { GeneralTrack } from 'mediainfo.js'

import type { FileDetailField } from './fileDetails'

// The raw report keeps track numbers and totals in their original string form.
type RawTrack = Partial<Record<Exclude<keyof GeneralTrack, 'extra'>, string>> & { extra?: Record<string, unknown> }

function formatPosition(position?: string, total?: string): string | undefined {
  if (!position) return total && `전체 ${total}`
  return total && !position.includes('/') ? `${position}/${total}` : position
}

function waveTagText(value: string): string {
  // Some RIFF INFO writers store UTF-8 where MediaInfo expects Latin-1.
  if (!/[\x80-\xff]/.test(value) || /[^\x00-\xff]/.test(value)) return value
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(value, char => char.charCodeAt(0)))
  } catch {
    return value
  }
}

export function getMusicFields(report: string): FileDetailField[] {
  const result = JSON.parse(report) as { media?: { track?: RawTrack[] } }
  const track = result.media?.track?.find(entry => entry['@type'] === 'General')
  if (!track) return []

  const fields: FileDetailField[] = []
  const wave = track.Format === 'Wave'
  function add(label: string, tag: unknown): void {
    if (typeof tag !== 'string' || !tag.trim()) return
    const value = tag.trim()
    fields.push({ label, value: wave ? waveTagText(value) : value })
  }

  add('곡명', track.Track || track.Title)
  add('아티스트', track.Performer || (wave && track.Director))
  add('앨범', track.Album || track.extra?.ALBUM || (wave && track.OriginalSourceForm_Name))
  add('앨범 아티스트', track.Album_Performer || track.extra?.ALBUM_ARTIST)
  add('작곡가', track.Composer || track.extra?.COMPOSER)
  add('장르', track.Genre)
  add('발매일', track.Released_Date)
  if (track.Recorded_Date !== track.Released_Date) add('날짜', track.Recorded_Date)

  // WAV INFO's IPRT is a track number, reported by MediaInfo as Part_Position.
  const waveTrack = wave && !track.Track_Position && track.Part_Position
  add('트랙 번호', waveTrack
    ? formatPosition(waveTrack, track.Part_Position_Total)
    : formatPosition(track.Track_Position, track.Track_Position_Total))
  if (!waveTrack) add('디스크 번호', formatPosition(track.Part_Position, track.Part_Position_Total) || track.extra?.DISC)
  add('메모', track.Comment || track.extra?.comment || track.extra?.COMMENT)
  return fields
}
