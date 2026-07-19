export type OwnerId = string | number;

export type OwnedResource = Readonly<{
  ownerId: OwnerId;
}>;
