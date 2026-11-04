import { createFileRoute } from '@tanstack/react-router'
import TransportistaPortal from '@/features/transportista/portal'

export const Route = createFileRoute('/transportista')({
  component: TransportistaPortal,
})
