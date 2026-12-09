'use client'

import { useParams } from 'next/navigation'
import BroadcastDetail from '../../../components/broadcasts/BroadcastDetail'

export default function BroadcastPage() {
  const { id } = useParams()
  return <BroadcastDetail id={id} />
}
