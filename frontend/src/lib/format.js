export function formatDateRange(start, end) {
  if (!start || !end) return ''
  const fmt = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  return `${fmt(start)} — ${fmt(end)}`
}

export function tripImage(destination = '') {
  const value = destination.toLowerCase()
  if (/ital|рим|rome|como|итал/.test(value)) return 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=1400&q=85'
  if (/france|париж|paris|франц/.test(value)) return 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1400&q=85'
  if (/japan|токио|япони|kyoto/.test(value)) return 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1400&q=85'
  if (/swiss|швейц|alps|альп/.test(value)) return 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=1400&q=85'
  return 'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1400&q=85'
}

export function categoryLabel(category) {
  return ({ sight: 'Достопримечательность', food: 'Еда', accommodation: 'Жильё', transport: 'Транспорт', shopping: 'Покупки', nature: 'Природа', entertainment: 'Развлечения', other: 'Другое' })[category] || 'Место'
}
