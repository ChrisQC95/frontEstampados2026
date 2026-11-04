export interface Vehiculo {
  id?: number;
  usuarioId: number;
  placa: string;
  marca?: string;
  modelo?: string;
  capacidadCargaKg?: number | null;
  activo: boolean;
}
