export function formatDateRange(start, end) {
  if (!start || !end) return ''
  const sameYear = start.slice(0, 4) === end.slice(0, 4)
  const fmt = value => new Date(`${value}T00:00:00`).toLocaleDateString('ru-RU', {
    day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric',
  })
  if (start === end) return fmt(start)
  if (start.slice(0, 7) === end.slice(0, 7)) return `${Number(start.slice(8))}–${fmt(end)}`
  return `${fmt(start)} — ${fmt(end)}`
}

export function categoryLabel(category) {
  return ({ sight: 'Достопримечательность', food: 'Еда', accommodation: 'Жильё', transport: 'Транспорт', shopping: 'Покупки', nature: 'Природа', entertainment: 'Развлечения', other: 'Другое' })[category] || 'Место'
}
