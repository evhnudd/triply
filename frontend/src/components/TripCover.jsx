import { assetUrl } from '../lib/api'
import capitals from '../img/capitals.png'
import rivers from '../img/rivers.png'
import nature from '../img/nature.png'
import world from '../img/world.png'

const sheets = [capitals, rivers, nature, world]
const landscapes = { 0: 'lighthouse', 3: 'kazan', 6: 'sochi' }
const themes = [
  /калининград|балтик|маяк|зеленоградск|светлогорск/,
  /москв|moscow/,
  /петербург|питер|спб|нева/,
  /казан|татарстан/,
  /нижний новгород|нижнего новгорода|волга/,
  /екатеринбург|урал/,
  /сочи|адлер|черное море|геленджик|анапа/,
  /ярослав|золотое кольцо|суздал/,
  /лыж|сноуборд|горн|горы|альп|кавказ|домбай|шерегеш/,
  /море|пляж|остров|тропик|бали|тайланд|таиланд|мальдив|турци/,
  /лес|поход|озер|палатк|кемпинг|байкал|карели|алтай/,
  /пол[ея]|лаванд|тоскан|итал|прованс|дач/,
  /киото|токио|япон|сакур|фудзи/,
  /европ|париж|праг|трамва|венец|вена|берлин/,
  /север|сияни|мурманск|териберк|лапланд|зим|новый год/,
  /пустын|шар[ыа]|каппадок|егип|марокко|дуба/,
]

function illustration(trip) {
  for (const text of [trip.destination_name, trip.title, trip.description]) {
    if (!text) continue
    const subject = text.toLowerCase().replaceAll('ё', 'е')
    const match = themes.findIndex(pattern => pattern.test(subject))
    if (match >= 0) return match
  }
  const month = Number(trip.start_date?.slice(5, 7))
  const choices = month === 12 || month < 3 ? [8, 14, 13] : [9, 10, 11, 13, 15]
  return choices[(trip.id ?? 0) % choices.length]
}

export default function TripCover({ trip }) {
  const index = illustration(trip)
  const custom = trip.cover_image_url
  if (!custom && landscapes[index]) return <div className={`trip-art landscape ${landscapes[index]}`} aria-hidden="true" />
  const position = [index % 2, Math.floor(index / 2) % 2]
  return <div className="trip-art" aria-hidden="true">
    {custom ? <img src={assetUrl(custom)} alt="" /> :
      <img className="postcard-sheet" alt="" loading="lazy" src={sheets[Math.floor(index / 4)]}
        style={{ left: position[0] ? '-104%' : '-1%', top: position[1] ? '-104%' : '-1%' }} />}
  </div>
}
