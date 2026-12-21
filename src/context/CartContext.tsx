"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { CartItem } from "@/lib/types";

interface CartContextValue {
  items: CartItem[];
  isOpen: boolean;
  totalItems: number;
  subtotalBrl: number;
  openCart: () => void;
  closeCart: () => void;
  addItem: (item: CartItem, openDrawer?: boolean) => void;
  removeItem: (vid: string) => void;
  updateQuantity: (vid: string, quantity: number) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

const STORAGE_KEY = "lnstore_cart_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setItems(parsed);
        }
      }
    } catch {
      // ignora storage inválido
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignora quota excedida
    }
  }, [items, hydrated]);

  const addItem = (newItem: CartItem, openDrawer = true) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.vid === newItem.vid);
      if (existing) {
        return prev.map((i) =>
          i.vid === newItem.vid
            ? { ...i, quantidade: i.quantidade + Math.max(1, newItem.quantidade) }
            : i
        );
      }
      return [...prev, { ...newItem, quantidade: Math.max(1, newItem.quantidade) }];
    });
    if (openDrawer) setIsOpen(true);
  };

  const removeItem = (vid: string) => {
    setItems((prev) => prev.filter((i) => i.vid !== vid));
  };

  const updateQuantity = (vid: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(vid);
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.vid === vid ? { ...i, quantidade: Math.min(20, quantity) } : i))
    );
  };

  const clearCart = () => setItems([]);

  const value = useMemo<CartContextValue>(() => {
    const totalItems = items.reduce((acc, item) => acc + item.quantidade, 0);
    const subtotalBrl =
      Math.round(items.reduce((acc, item) => acc + item.precoBrl * item.quantidade, 0) * 100) /
      100;

    return {
      items,
      isOpen,
      totalItems,
      subtotalBrl,
      openCart: () => setIsOpen(true),
      closeCart: () => setIsOpen(false),
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
    };
  }, [items, isOpen]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart deve ser usado dentro de CartProvider");
  }
  return ctx;
}
