import { z } from 'zod';

export const AssignShipmentSchema = z.object({
  vehicle_id: z.string().uuid({ message: 'vehicle_id must be a valid UUID' }),
  driver_id: z.string().uuid({ message: 'driver_id must be a valid UUID' }).nullable().optional(),
  booking_id: z.string().uuid({ message: 'booking_id must be a valid UUID' }).optional(),
});

export type AssignShipmentDto = z.infer<typeof AssignShipmentSchema>;
