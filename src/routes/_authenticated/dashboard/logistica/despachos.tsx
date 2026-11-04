import { createFileRoute } from '@tanstack/react-router'
import DespachosPage from '@/features/despachos'

export const Route = createFileRoute('/_authenticated/dashboard/logistica/despachos')({ component: DespachosPage })
