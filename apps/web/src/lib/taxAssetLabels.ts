import type {
  AssetClass,
  AssetOwnership,
  NonDeductibleReason,
  UsageProfileKind,
} from "@easy-invoice/tax";

export const ASSET_CLASS_OPTIONS: { id: AssetClass; label: string; examples: string }[] = [
  { id: "motor_vehicle", label: "Motor vehicle", examples: "Car, van, lorry, motorcycle" },
  { id: "ict", label: "Computer and ICT equipment", examples: "Laptop, desktop, phone, tablet, software" },
  { id: "office_equipment", label: "Office equipment", examples: "Printer, aircon, safe, camera" },
  { id: "furniture", label: "Furniture and fittings", examples: "Desk, chair, shelving, signboard" },
  { id: "plant_machinery", label: "Plant and machinery", examples: "Tools, workshop machines, generators" },
  { id: "heavy_machinery", label: "Heavy machinery", examples: "Excavator, forklift, crane" },
  { id: "other", label: "Other asset", examples: "Anything else kept for more than two years" },
];

export const ASSET_CLASS_STATEMENT_LABELS: Record<AssetClass, string> = {
  motor_vehicle: "MOTOR VEHICLES",
  heavy_machinery: "HEAVY MACHINERY",
  plant_machinery: "PLANT AND MACHINERY",
  office_equipment: "OFFICE EQUIPMENT",
  furniture: "FURNITURE AND FITTINGS",
  ict: "COMPUTERS AND ICT EQUIPMENT",
  other: "OTHER ASSETS",
};

export function assetClassLabel(value: AssetClass): string {
  return ASSET_CLASS_OPTIONS.find((item) => item.id === value)?.label ?? value;
}

export const OWNERSHIP_OPTIONS: { id: AssetOwnership; label: string }[] = [
  { id: "own_name", label: "My own name" },
  { id: "enterprise_name", label: "My registered business (enterprise) name" },
  { id: "spouse_or_family", label: "My spouse's or a family member's name" },
  { id: "sdn_bhd", label: "A Sdn Bhd company" },
];

export const PROFILE_KIND_OPTIONS: { id: UsageProfileKind; label: string; hint: string }[] = [
  { id: "vehicle", label: "Vehicle", hint: "Petrol, toll, parking, servicing, road tax, insurance" },
  { id: "phone", label: "Phone", hint: "Mobile plan and phone bills" },
  { id: "internet", label: "Internet", hint: "Home broadband used for work" },
  { id: "home_office", label: "Home office", hint: "Share of electricity, water, or rent for a room used for work" },
  { id: "laptop", label: "Laptop or computer", hint: "A device used for both work and personal use" },
  { id: "other", label: "Other", hint: "Any other cost used partly for the business" },
];

export function profileKindLabel(value: UsageProfileKind): string {
  return PROFILE_KIND_OPTIONS.find((item) => item.id === value)?.label ?? value;
}

export const NON_DEDUCTIBLE_LABELS: Record<NonDeductibleReason, string> = {
  fine: "Fine or summons (saman)",
  private: "Private, not for the business",
  capital: "Capital item, not a running cost",
};
