import { ClipboardList, PackageCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ViewId = "orders" | "receiving";

export interface AppViewDef {
  id: ViewId;
  label: string;
  subtitle: string;
  icon: LucideIcon;
}

export const FACTORY_ORDER_VIEWS: AppViewDef[] = [
  {
    id: "orders",
    label: "Đặt hàng",
    subtitle: "Theo dõi tiến độ nhập hàng, công nợ & VAT theo từng lô đặt xưởng",
    icon: ClipboardList,
  },
  {
    id: "receiving",
    label: "Nhập hàng",
    subtitle: "Sổ nhật ký từng đợt xưởng giao hàng về shop",
    icon: PackageCheck,
  },
];
