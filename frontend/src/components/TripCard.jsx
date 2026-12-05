import { ArrowUpRight, CalendarDays, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDateRange, tripImage } from '../lib/format'
import { assetUrl } from '../lib/api'

export default function TripCard({ trip, index = 0 }) {
  return (
    <Link to={`/trips/${trip.id}`} className={`trip-tile trip-tile--${index % 3}`}>
      <div className="trip-tile__image" style={{ backgroundImage: `url("${trip.cover_image_url ? assetUrl(trip.cover_image_url) : tripImage(trip.destination_name)}")` }} />
      <div className="trip-tile__shade" />
      <div className="trip-tile__top"><span className="eyebrow">{trip.destination_name}</span><span className="round-arrow"><ArrowUpRight size={17} /></span></div>
      <div className="trip-tile__bottom">
        <h2>{trip.title}</h2>
        <div className="trip-tile__meta"><span><CalendarDays size={14} />{formatDateRange(trip.start_date, trip.end_date)}</span><span><Users size={14} />{trip.travelers_count}</span></div>
      </div>
    </Link>
  )
}
