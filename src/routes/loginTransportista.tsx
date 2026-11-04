import { createFileRoute } from '@tanstack/react-router'
import TransportistaLogin from '@/features/transportista/login'

export const Route = createFileRoute('/loginTransportista')({
  component: TransportistaLogin,
})
