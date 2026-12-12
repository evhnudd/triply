import TripCover from './TripCover'
import { ArrowRight, CalendarDays, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDateRange } from '../lib/format'

export default function TripCard({ trip, featured = false, idea = false }) {
  return <Link to={idea ? '/recommendations' : `/trips/${trip.id}`}
    state={idea ? { destination: trip.destination_name } : undefined}
    className={featured ? 'journey-card featured' : 'journey-card'}>
    <div className="journey-card__cover"><TripCover trip={trip} /></div>
    <div className="journey-card__body">
      <h3>{trip.title}</h3>
      <div className="journey-card__meta">
        {idea ? <span>Идея для поездки</span> : <>
          <span><CalendarDays />{formatDateRange(trip.start_date, trip.end_date)}</span>
          <span aria-label={`Путешественники: ${trip.travelers_count}`}><Users />{trip.travelers_count}</span>
        </>}
        <ArrowRight className="journey-arrow" aria-hidden="true" />
      </div>
    </div>
  </Link>
}
