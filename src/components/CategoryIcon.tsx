import {
  Car,
  Home,
  Laptop,
  Plane,
  Shield,
  ShoppingBag,
  Tag,
  Utensils,
  Wallet,
  Zap,
  Sparkles,
  Heart,
  GraduationCap,
  Coffee,
  Gift,
  Dumbbell,
} from 'lucide-react';

const ICON_MAP = {
  Utensils,
  Car,
  Home,
  ShoppingBag,
  Zap,
  Tag,
  Wallet,
  Laptop,
  Plane,
  Shield,
  Sparkles,
  Heart,
  GraduationCap,
  Coffee,
  Gift,
  Dumbbell,
};

export function CategoryIcon({
  name,
  size = 16,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const Comp = (ICON_MAP as Record<string, typeof Tag>)[name] || Tag;
  return <Comp size={size} className={className} aria-hidden="true" />;
}
