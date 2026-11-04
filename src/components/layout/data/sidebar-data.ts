import {
  Store,
  ShoppingBag,
  LayoutDashboard,
  Package,
  Users,
  FileText,
  PlusCircle,
  History,
  ClipboardList,
  Settings,
  UserCog,
  Tags,
  Truck,
  IdCard,
  FileDigit,
  Landmark,
  ShieldCheck,
  Images,
  Route as RouteIcon,
} from 'lucide-react'
import { type SidebarData } from '../types'

export const sidebarData: SidebarData = {
  user: {
    name: 'Usuario Sabiduría',
    email: 'admin@sabiduria.com',
    avatar: '',
  },
  teams: [
    {
      name: 'Sabiduría',
      logo: Store,
      plan: 'Gestión de sublimados',
    },
  ],
  navGroups: [
    {
      title: 'Principal',
      items: [
        {
          title: 'Dashboard',
          url: '/dashboard',
          icon: LayoutDashboard,
        },
      ],
    },
    {
      title: 'Catálogos',
      items: [
        {
          title: 'Productos',
          url: '/dashboard/productos',
          icon: Package,
        },
        {
          title: 'Productos de Tienda',
          url: '/dashboard/tienda-productos',
          icon: ShoppingBag,
        },
        {
          title: 'Categorías',
          url: '/dashboard/categorias',
          icon: Tags,
        },
        {
          title: 'Socios de Negocio',
          url: '/dashboard/socios',
          icon: Users,
        },
        {
          title: 'Series',
          url: '/dashboard/series',
          icon: FileDigit,
        },
      ],
    },
    {
      title: 'Logística',
      items: [
        {
          title: 'Vehículos',
          url: '/dashboard/vehiculos',
          icon: Truck,
        },
        {
          title: 'Conductores',
          url: '/dashboard/conductores',
          icon: IdCard,
        },
        {
          title: 'Despachos y rutas',
          url: '/dashboard/logistica/despachos',
          icon: RouteIcon,
        },
        {
          title: 'Mockups',
          url: '/dashboard/mockups',
          icon: Images,
        },
      ],
    },
    {
      title: 'Operaciones',
      items: [
        {
          title: 'Ventas',
          icon: FileText,
          items: [
            {
              title: 'Nueva Venta',
              url: '/dashboard/ventas/nueva',
              icon: PlusCircle,
            },
            {
              title: 'Por facturar',
              url: '/dashboard/ventas/por-facturar',
              icon: ClipboardList,
            },
            {
              title: 'Pedidos de tienda',
              url: '/dashboard/ventas/pedidos-tienda',
              icon: ShoppingBag,
            },
            {
              title: 'Historial de Ventas',
              url: '/dashboard/ventas/historial',
              icon: History,
            },
          ],
        },
      ],
    },
    {
      title: 'Administración',
      items: [
        {
          title: 'Configuración',
          icon: Settings,
          items: [
            {
              title: 'Mi Perfil',
              url: '/dashboard/configuracion/perfil',
              icon: UserCog,
            },
            {
              title: 'Cuentas Bancarias',
              url: '/dashboard/configuracion/cuentas-bancarias',
              icon: Landmark,
            },
            {
              title: 'Usuarios',
              url: '/dashboard/configuracion/usuarios',
              icon: ShieldCheck,
            },
          ],
        },
      ],
    },
  ],
}



