export type FlightLogContentSniffResult = Readonly<{
  bom: boolean;
  detectedType: 'CSV_TEXT';
}>;

export class FlightLogContentSniffError extends Error {
  public constructor(
    public readonly code: 'FLIGHT_LOG_FILE_CONTENT_INVALID' | 'FLIGHT_LOG_FILE_TYPE_INVALID',
  ) {
    super(code);
    this.name = 'FlightLogContentSniffError';
  }
}

export function sniffFlightLogCsvContent(bytes: Buffer): FlightLogContentSniffResult {
  if (bytes.byteLength === 0)
    throw new FlightLogContentSniffError('FLIGHT_LOG_FILE_CONTENT_INVALID');
  const prefix = bytes.subarray(0, Math.min(bytes.byteLength, 4096));
  if (hasUnsupportedSignature(prefix) || prefix.includes(0) || binaryRatio(prefix) > 0.05)
    throw new FlightLogContentSniffError('FLIGHT_LOG_FILE_TYPE_INVALID');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(prefix);
  } catch {
    throw new FlightLogContentSniffError('FLIGHT_LOG_FILE_CONTENT_INVALID');
  }
  return Object.freeze({
    bom: prefix.length >= 3 && prefix[0] === 0xef && prefix[1] === 0xbb && prefix[2] === 0xbf,
    detectedType: 'CSV_TEXT',
  });
}

function hasUnsupportedSignature(bytes: Buffer): boolean {
  const signatures = [
    Buffer.from([0x4d, 0x5a]),
    Buffer.from([0x7f, 0x45, 0x4c, 0x46]),
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from('%PDF-'),
    Buffer.from([0xfe, 0xed, 0xfa, 0xce]),
    Buffer.from([0xfe, 0xed, 0xfa, 0xcf]),
    Buffer.from([0xcf, 0xfa, 0xed, 0xfe]),
    Buffer.from([0xca, 0xfe, 0xba, 0xbe]),
  ];
  return signatures.some(
    (signature) =>
      bytes.length >= signature.length && bytes.subarray(0, signature.length).equals(signature),
  );
}

function binaryRatio(bytes: Buffer): number {
  let binary = 0;
  for (const byte of bytes) if (byte < 9 || (byte > 13 && byte < 32)) binary += 1;
  return binary / bytes.byteLength;
}
