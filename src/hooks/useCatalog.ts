import { useCallback, useEffect, useState } from 'react'
import { supabase, ORGANIZATION_ID } from '../supabase/client'
import { DEFAULT_CATEGORIES, isMissingObjectError } from '../lib/catalog'
import type { ProductBrand, ProductCategoryRow, Supplier } from '../types'

// ======================================================
// الكتالوج: الفئات والعلامات التجارية والموردون (المرحلة 3)
// قبل تطبيق الترحيل 5: الجداول غير موجودة ⇒ missingTable = true
// بدل رسالة خطأ تقنية.
// ======================================================

interface ListState<T> {
  items: T[]
  isLoading: boolean
  error: string | null
  missingTable: boolean
}

const EMPTY = { items: [], isLoading: true, error: null, missingTable: false }

/** فئات المؤسسة — القراءة عامة (يستخدمها المتجر أيضاً) */
export function useCategories() {
  const [state, setState] = useState<ListState<ProductCategoryRow>>(EMPTY)

  const fetchAll = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true }))
    const { data, error } = await supabase
      .from('product_categories')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .order('sort_order', { ascending: true })

    if (error) {
      setState({ items: [], isLoading: false, missingTable: isMissingObjectError(error), error: isMissingObjectError(error) ? null : error.message })
      return
    }
    setState({ items: (data as ProductCategoryRow[]) ?? [], isLoading: false, error: null, missingTable: false })
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  return { categories: state.items, isLoading: state.isLoading, error: state.error, missingTable: state.missingTable, refetch: fetchAll }
}

export function useBrands() {
  const [state, setState] = useState<ListState<ProductBrand>>(EMPTY)

  const fetchAll = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true }))
    const { data, error } = await supabase
      .from('product_brands')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .order('name', { ascending: true })

    if (error) {
      setState({ items: [], isLoading: false, missingTable: isMissingObjectError(error), error: isMissingObjectError(error) ? null : error.message })
      return
    }
    setState({ items: (data as ProductBrand[]) ?? [], isLoading: false, error: null, missingTable: false })
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  return { brands: state.items, isLoading: state.isLoading, error: state.error, missingTable: state.missingTable, refetch: fetchAll }
}

/** الموردون — بيانات داخلية: تُقرأ لمدير المؤسسة فقط (RLS) */
export function useSuppliers() {
  const [state, setState] = useState<ListState<Supplier>>(EMPTY)

  const fetchAll = useCallback(async () => {
    setState(s => ({ ...s, isLoading: true }))
    const { data, error } = await supabase
      .from('suppliers')
      .select('*')
      .eq('organization_id', ORGANIZATION_ID)
      .order('name', { ascending: true })

    if (error) {
      setState({ items: [], isLoading: false, missingTable: isMissingObjectError(error), error: isMissingObjectError(error) ? null : error.message })
      return
    }
    setState({ items: (data as Supplier[]) ?? [], isLoading: false, error: null, missingTable: false })
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  return { suppliers: state.items, isLoading: state.isLoading, error: state.error, missingTable: state.missingTable, refetch: fetchAll }
}

type Result = { error: string | null }

/** عمليات الكتابة على جداول الكتالوج (مدير المؤسسة فقط — مفروضة بـ RLS) */
export function useCatalogAdmin() {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const run = async (fn: () => Promise<{ error: { message: string } | null }>): Promise<Result> => {
    setIsSubmitting(true)
    const { error } = await fn()
    setIsSubmitting(false)
    return { error: error?.message ?? null }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (name: 'product_categories' | 'product_brands' | 'suppliers') => supabase.from(name) as any

  return {
    isSubmitting,

    createCategory: (values: Partial<ProductCategoryRow>) =>
      run(() => table('product_categories').insert({ ...values, organization_id: ORGANIZATION_ID })),
    updateCategory: (id: string, values: Partial<ProductCategoryRow>) =>
      run(() => table('product_categories').update(values).eq('id', id)),
    deleteCategory: (id: string) =>
      run(() => table('product_categories').delete().eq('id', id)),

    createBrand: (values: Partial<ProductBrand>) =>
      run(() => table('product_brands').insert({ ...values, organization_id: ORGANIZATION_ID })),
    updateBrand: (id: string, values: Partial<ProductBrand>) =>
      run(() => table('product_brands').update(values).eq('id', id)),
    deleteBrand: (id: string) =>
      run(() => table('product_brands').delete().eq('id', id)),

    createSupplier: (values: Partial<Supplier>) =>
      run(() => table('suppliers').insert({ ...values, organization_id: ORGANIZATION_ID })),
    updateSupplier: (id: string, values: Partial<Supplier>) =>
      run(() => table('suppliers').update(values).eq('id', id)),
    deleteSupplier: (id: string) =>
      run(() => table('suppliers').delete().eq('id', id)),

    /** ينشئ الفئات الأربع الافتراضية (يُستخدم مرة واحدة على كتالوج فارغ) */
    seedDefaultCategories: () =>
      run(() => table('product_categories').insert(
        DEFAULT_CATEGORIES.map(c => ({ ...c, organization_id: ORGANIZATION_ID })),
      )),
  }
}
