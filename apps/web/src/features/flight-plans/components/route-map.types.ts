export type UserLocationRequestSource = 'AUTO' | 'USER';

export type UserLocationResolution = 'HOME_CREATED' | 'HOME_PRESERVED' | 'HOME_REPLACEMENT_PENDING';

export type RouteSearchPreview = Readonly<{
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}>;
