/** Sadakat programının eski adı "Circle" → "Dünya". Kayıtlı metinleri (şablon, ayar, seviye) bir kez dönüştürmek için. */
export function circleToDunya(s: string): string {
  return s
    .replace(/(Lavionne|LA VIONNE|La Vionne) Circle(?:'|’)a/g, "Lavionne Dünyası'na")
    .replace(/(Lavionne|La Vionne) Circle/g, "Lavionne Dünyası")
    .replace(/LA VIONNE Circle|LAVIONNE CIRCLE/g, "LAVIONNE DÜNYASI")
    .replace(/Circle(?:'|’)a katıl/g, "Lavionne Dünyası'na katıl")
    .replace(/Circle ayrıcalık/g, "Lavionne Dünyası ayrıcalık")
    .replace(/Circle/g, "Dünya");
}
