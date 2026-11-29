import { useState, useEffect } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import type { Order } from '../types'
import { useAuth } from '../context/AuthContext'
import { rpcText, salesErrorMessage } from '../lib/sales'

// ======================================================
// Hook لإدارة الطلبات (للعميل وللأدمن)
// ======================================================

// جلب طلبات العميل الحالي
export function useMyOrders() {
  const { user } = useAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) {
      setIsLoading(false)
      return
    }

    supabase
      .from('orders')
      .select(`
        *,
        items:order_items(
          *,
          product:products(*)
        )
      `)
      .eq('organization_id', ORGANIZATION_ID)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data, error: err }) => {
        if (err) setError(err.message)
        else setOrders((data as unknown as Order[]) ?? [])
        setIsLoading(false)
      })
  }, [user])

  return { orders, isLoading, error }
}

// جلب جميع الطلبات (للأدمن فقط)
export function useAllOrders() {
  const [orders, setOrders] = useState<Order[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchOrders = async () => {
    setIsLoading(true)
    const { data, error: err } = await supabase
      .from('orders')
      .select(`
        *,
        items:order_items(
          *,
          product:products(*)
        ),
        user:profiles!orders_user_id_fkey(full_name, email, phone)
      `)
      .eq('organization_id', ORGANIZATION_ID)
      .order('created_at', { ascending: false })

    if (err) setError(err.message)
    else setOrders((data as unknown as Order[]) ?? [])
    setIsLoading(false)
  }

  useEffect(() => { fetchOrders() }, [])

  return { orders, isLoading, error, refetch: fetchOrders }
}

// Hook لإنشاء طلب جديد من المتجر.
// ⚠️ الواجهة لا ترسل سعراً ولا مجموعاً: الخادم (place_order) يقرأ الأسعار من جدول المنتجات
// ويحسب المجموع ويتحقق من توفر المنتج والمخزون. (يغلق ثغرة S1 — الترحيل 9)
export function useCreateOrder() {
  const { user } = useAuth()
  const [isSubmitting, setIsSubmitting] = useState(false)

  const createOrder = async (params: {
    items: Array<{ productId: string; quantity: number }>
    shippingAddress: string
    phone: string
    notes?: string
  }): Promise<{ error: string | null; orderId: string | null }> => {
    if (!user) return { error: 'يجب تسجيل الدخول أولاً', orderId: null }
    setIsSubmitting(true)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)('place_order', {
        p_organization_id: ORGANIZATION_ID,
        p_items: params.items.map(i => ({ product_id: i.productId, quantity: i.quantity })),
        p_shipping_address: params.shippingAddress,
        p_phone: params.phone,
        p_notes: params.notes ?? '',
      })
      if (error) return { error: salesErrorMessage(rpcText(error)), orderId: null }
      return { error: null, orderId: (data as string) ?? null }
    } finally {
      setIsSubmitting(false)
    }
  }

  return { createOrder, isSubmitting }
}
