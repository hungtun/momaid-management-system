import {
  AlertTriangle,
  ClipboardList,
  Layers,
  PackageCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ViewId = "orders" | "receiving" | "reconciliation" | "catalog";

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
    subtitle: "Theo dõi tiến độ nhập hàng & thanh toán theo từng lô đặt xưởng",
    icon: ClipboardList,
  },
  {
    id: "receiving",
    label: "Nhập hàng",
    subtitle: "Sổ nhật ký từng đợt xưởng giao hàng về shop",
    icon: PackageCheck,
  },
  {
    id: "reconciliation",
    label: "Đối soát",
    subtitle: "Xử lý phiếu chưa gắn mã, lô lệch size và cảnh báo từ sheet cũ",
    icon: AlertTriangle,
  },
  {
    id: "catalog",
    label: "Theo mẫu",
    subtitle: "Tổng hợp số lượng đặt và thực nhập theo từng mẫu & màu sắc",
    icon: Layers,
  },
];
