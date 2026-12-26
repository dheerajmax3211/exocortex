import { cookies } from 'next/headers';
import { ZONE_COOKIE, zoneOr } from '@/lib/their-time';

export const theirZone = async (): Promise<string> => zoneOr((await cookies()).get(ZONE_COOKIE)?.value);
