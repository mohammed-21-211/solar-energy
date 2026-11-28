import { useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import type { Product } from '../types'

// ======================================================
// منتجات الكتالوج التي تحتاجها الحاسبة (ألواح، بطاريات، إنفرترات)
// بلا أي فلتر سعر — الحاسبة تحتاج الكتالوج كاملاً لتقترح منظومة.
// ======================================================

export function useCalculatorCatalog() {
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase
      .from('products')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .in('category', ['panel', 'battery', 'inverter'])
      .then(({ data, error: err }) => {
        if (cancelled) return
        if (err) setError(err.message)
        else setProducts((data as Product[]) ?? [])
        setIsLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  return { products, isLoading, error }
}
