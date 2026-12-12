import { ArrowUpRight, BedDouble, Plane } from 'lucide-react'

export default function BookingLinks({ booking, trip }) {
  if (!booking) return null
  const savedFlight = trip?.flight_offer_url
  const savedHotel = trip?.hotel_offer_url
  const manual = []
  if (!savedFlight && !booking.flights_prefilled) manual.push('маршрут на Авиасейлс')
  if (!savedHotel && !booking.hotels_prefilled) manual.push('город и даты на Яндекс Путешествиях')

  return <section className="travel-search" aria-label="Билеты и жильё">
    <div className="booking-links">
      <a href={savedFlight || booking.flights} target="_blank" rel="noopener noreferrer">
        <Plane size={19} />{savedFlight ? 'Выбранные билеты' : 'Найти билеты'}<ArrowUpRight size={17} />
      </a>
      <a href={savedHotel || booking.hotels} target="_blank" rel="noopener noreferrer">
        <BedDouble size={20} />{savedHotel ? 'Выбранное жильё' : 'Найти жильё'}<ArrowUpRight size={17} />
      </a>
    </div>
    <small>{manual.length ? 'Укажи ' + manual.join(' и ') + '. ' : ''}Проверь даты, число гостей и цены на сайте поиска.</small>
  </section>
}
