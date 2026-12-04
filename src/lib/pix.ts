function formatEmvField(id: string, value: string): string {
  const length = value.length.toString().padStart(2, "0");
  return `${id}${length}${value}`;
}

function sanitizeText(value: string, maxLength: number): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, maxLength);
}

function calcCrc16(payload: string): string {
  let crc = 0xffff;

  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function generateStaticPixCode(params: {
  pixKey: string;
  amount: number;
  merchantName?: string;
  merchantCity?: string;
  txId?: string;
}): string {
  const key = params.pixKey.trim();
  const amountFixed = params.amount.toFixed(2);
  const name =
    sanitizeText(
      params.merchantName ||
        process.env.NEXT_PUBLIC_PIX_MERCHANT_NAME ||
        "BARBERPRO",
      25,
    ) || "BARBERPRO";
  const city =
    sanitizeText(
      params.merchantCity ||
        process.env.NEXT_PUBLIC_PIX_MERCHANT_CITY ||
        "BRASIL",
      15,
    ) || "BRASIL";
  const txId = sanitizeText(params.txId || "ASSINATURA", 25) || "ASSINATURA";

  // 00: Payload Format Indicator
  const payloadFormatIndicator = formatEmvField("00", "01");

  // 26: Merchant Account Information (GUI BR.GOV.BCB.PIX + Chave)
  const gui = formatEmvField("00", "br.gov.bcb.pix");
  const keyField = formatEmvField("01", key);
  const merchantAccountInfo = formatEmvField("26", `${gui}${keyField}`);

  // 52: Merchant Category Code (0000 = não especificado)
  const mcc = formatEmvField("52", "0000");

  // 53: Transaction Currency (986 = BRL)
  const currency = formatEmvField("53", "986");

  // 54: Transaction Amount
  const amountField = formatEmvField("54", amountFixed);

  // 58: Country Code
  const countryCode = formatEmvField("58", "BR");

  // 59: Merchant Name
  const merchantNameField = formatEmvField("59", name);

  // 60: Merchant City
  const merchantCityField = formatEmvField("60", city);

  // 62: Additional Data Field Template (05 = Reference Label / txId)
  const txIdField = formatEmvField("05", txId);
  const additionalDataField = formatEmvField("62", txIdField);

  // 63: CRC16
  const partialPayload = `${payloadFormatIndicator}${merchantAccountInfo}${mcc}${currency}${amountField}${countryCode}${merchantNameField}${merchantCityField}${additionalDataField}6304`;
  const crc = calcCrc16(partialPayload);

  return `${partialPayload}${crc}`;
}
