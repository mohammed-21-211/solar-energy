import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { isMissingObjectError, stockErrorMessage } from '../lib/catalog'
import type { InventoryMovement, LowStockProduct, MovementType, ProductCost } from '../types'

// ======================================================
// المخزون (المرحلة 3)
// تغيير الرصيد يتم حصراً عبر دالتَي القاعدة adjust_stock / set_stock:
// معاملة واحدة، قفل صف المنتج، رفض المخزون السالب، وتسجيل الحركة.
// ======================================================

interface MovementsState {
  movements: InventoryMovement[]
  isLoading: boolean
  error: string | null
  missingTable: boolean
}

/** سجل الحركات — كل المؤسسة، أو منتج واحد عند تمرير productId */
export function useInventoryMovements(productId?: string, limit = 100) {
  const [state, setState] = useState<MovementsState>({ movements: [], isLoading: true, error: null, missingTable: false })

  const fetchAll = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true }))
    let query = supabase
      .from('inventory_movements')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (productId) query = query.eq('product_id', productId)

    const { data, error } = await query
    if (error) {
      setState({
        movements: [], isLoading: false,
        missingTable: isMissingObjectError(error),
        error: isMissingObjectError(error) ? null : error.message,
      })
      return
    }
    setState({ movements: (data as InventoryMovement[]) ?? [], isLoading: false, error: null, missingTable: false })
  }, [productId, limit])

  useEffect(() => { fetchAll() }, [fetchAll])

  return { ...state, refetch: fetchAll }
}

/** تنبيهات نقص المخزون (View low_stock_products) */
export function useLowStock() {
  const [items, setItems] = useState<LowStockProduct[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [missingTable, setMissingTable] = useState(false)

  const fetchAll = useCallback(async () => {
    setIsLoading(true)
    const { data, error } = await supabase
      .from('low_stock_products')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .order('stock_quantity', { ascending: true })

    if (error) setMissingTable(isMissingObjectError(error))
    else setItems((data as LowStockProduct[]) ?? [])
    setIsLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  return { lowStock: items, isLoading, missingTable, refetch: fetchAll }
}

export interface StockResult {
  error: string | null
  /** الرصيد بعد الحركة */
  stock: number | null
}

/** تنفيذ حركات المخزون عبر دوال القاعدة */
export function useStockActions() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const adjustStock = async (params: {
    productId: string
    quantityChange: number
    movementType: MovementType
    note?: string
    unitCost?: number | null
  }): Promise<StockResult> => {
    setIsSubmitting(true)
    const { data, error } = await supabase.rpc('adjust_stock', {
      p_product_id: params.productId,
      p_quantity_change: params.quantityChange,
      p_movement_type: params.movementType,
      p_note: params.note ?? '',
      p_unit_cost: params.unitCost ?? null,
    })
    setIsSubmitting(false)
    if (error) return { error: stockErrorMessage(error.message), stock: null }
    return { error: null, stock: data as number }
  }

  const setStock = async (productId: string, newQuantity: number, note = ''): Promise<StockResult> => {
    setIsSubmitting(true)
    const { data, error } = await supabase.rpc('set_stock', {
      p_product_id: productId,
      p_new_quantity: newQuantity,
      p_note: note,
    })
    setIsSubmitting(false)
    if (error) return { error: stockErrorMessage(error.message), stock: null }
    return { error: null, stock: data as number }
  }

  return { adjustStock, setStock, isSubmitting }
}

/** تكلفة الشراء والمورّد لمنتج — لمدير المؤسسة فقط (RLS) */
export function useProductCosts() {
  const [costs, setCosts] = useState<Record<string, ProductCost>>({})
  const [missingTable, setMissingTable] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  const fetchAll = useCallback(async () => {
    setIsLoading(true)
    const { data, error } = await supabase
      .from('product_costs')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)

    if (error) setMissingTable(isMissingObjectError(error))
    else {
      const map: Record<string, ProductCost> = {}
      for (const row of (data as ProductCost[]) ?? []) map[row.product_id] = row
      setCosts(map)
    }
    setIsLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const saveCost = async (productId: string, values: { purchase_price: number | null; supplier_id: string | null; cost_currency?: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.from('product_costs') as any).upsert({
      product_id: productId,
      organization_id: ORGANIZATION_ID,
      purchase_price: values.purchase_price,
      supplier_id: values.supplier_id,
      cost_currency: values.cost_currency ?? 'SYP',
      updated_at: new Date().toISOString(),
    })
    if (!error) await fetchAll()
    return { error: error?.message ?? null }
  }

  return { costs, isLoading, missingTable, saveCost, refetch: fetchAll }
}
