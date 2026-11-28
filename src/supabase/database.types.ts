// ======================================================
// أنواع قاعدة البيانات — متوافقة مع Supabase SDK v2
// جداول المشروع في schema خاصة: solar_energy_syria
// (الجداول المشتركة profiles/organization_members تُقرأ عبر Views)
// ======================================================

type Json = string | number | boolean | null | { [key: string]: Json } | Json[]

export type Database = {
  solar_energy_syria: {
    Tables: {
      products: {
        Row: {
          id: string
          organization_id: string
          name: string
          description: string
          price: number
          category: 'panel' | 'battery' | 'inverter' | 'accessory'
          image_url: string
          power_watts: number | null
          capacity_kwh: number | null
          voltage: number | null
          stock_quantity: number
          is_featured: boolean
          created_at: string
          sku: string | null
          barcode: string | null
          category_id: string | null
          brand_id: string | null
          model: string
          specs: Json
          min_stock: number
          status: 'active' | 'inactive' | 'discontinued'
          warranty_months: number | null
          datasheet_url: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          description: string
          price: number
          category: 'panel' | 'battery' | 'inverter' | 'accessory'
          image_url: string
          power_watts?: number | null
          capacity_kwh?: number | null
          voltage?: number | null
          stock_quantity?: number
          is_featured?: boolean
          created_at?: string
          sku?: string | null
          barcode?: string | null
          category_id?: string | null
          brand_id?: string | null
          model?: string
          specs?: Json
          min_stock?: number
          status?: 'active' | 'inactive' | 'discontinued'
          warranty_months?: number | null
          datasheet_url?: string
        }
        Update: {
          organization_id?: string
          name?: string
          description?: string
          price?: number
          category?: 'panel' | 'battery' | 'inverter' | 'accessory'
          image_url?: string
          power_watts?: number | null
          capacity_kwh?: number | null
          voltage?: number | null
          stock_quantity?: number
          is_featured?: boolean
          sku?: string | null
          barcode?: string | null
          category_id?: string | null
          brand_id?: string | null
          model?: string
          specs?: Json
          min_stock?: number
          status?: 'active' | 'inactive' | 'discontinued'
          warranty_months?: number | null
          datasheet_url?: string
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          id: string
          organization_id: string
          name: string
          slug: string
          description: string
          legacy_key: 'panel' | 'battery' | 'inverter' | 'accessory' | null
          sort_order: number
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          slug: string
          description?: string
          legacy_key?: 'panel' | 'battery' | 'inverter' | 'accessory' | null
          sort_order?: number
          is_active?: boolean
        }
        Update: {
          name?: string
          slug?: string
          description?: string
          legacy_key?: 'panel' | 'battery' | 'inverter' | 'accessory' | null
          sort_order?: number
          is_active?: boolean
        }
        Relationships: []
      }
      product_brands: {
        Row: {
          id: string
          organization_id: string
          name: string
          country: string
          website: string
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          country?: string
          website?: string
          is_active?: boolean
        }
        Update: {
          name?: string
          country?: string
          website?: string
          is_active?: boolean
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          id: string
          organization_id: string
          name: string
          contact_name: string
          phone: string
          email: string
          address: string
          notes: string
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          contact_name?: string
          phone?: string
          email?: string
          address?: string
          notes?: string
          is_active?: boolean
        }
        Update: {
          name?: string
          contact_name?: string
          phone?: string
          email?: string
          address?: string
          notes?: string
          is_active?: boolean
        }
        Relationships: []
      }
      product_costs: {
        Row: {
          product_id: string
          organization_id: string
          purchase_price: number | null
          cost_currency: string
          supplier_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          product_id: string
          organization_id: string
          purchase_price?: number | null
          cost_currency?: string
          supplier_id?: string | null
          updated_by?: string | null
        }
        Update: {
          purchase_price?: number | null
          cost_currency?: string
          supplier_id?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      inventory_movements: {
        Row: {
          id: string
          organization_id: string
          product_id: string
          movement_type: 'initial' | 'purchase' | 'sale' | 'return' | 'adjustment' | 'damage' | 'loss'
          quantity_change: number
          resulting_stock: number
          unit_cost: number | null
          reference_type: string | null
          reference_id: string | null
          note: string
          created_by: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      customers: {
        Row: {
          id: string
          organization_id: string
          customer_type: 'individual' | 'company'
          name: string
          company_name: string
          phone: string
          phone_secondary: string
          email: string
          governorate: string
          address: string
          source: 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'
          notes: string
          is_active: boolean
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          customer_type?: 'individual' | 'company'
          name: string
          company_name?: string
          phone?: string
          phone_secondary?: string
          email?: string
          governorate?: string
          address?: string
          source?: 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'
          notes?: string
          is_active?: boolean
        }
        Update: {
          customer_type?: 'individual' | 'company'
          name?: string
          company_name?: string
          phone?: string
          phone_secondary?: string
          email?: string
          governorate?: string
          address?: string
          source?: 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'
          notes?: string
          is_active?: boolean
        }
        Relationships: []
      }
      customer_contacts: {
        Row: {
          id: string
          organization_id: string
          customer_id: string
          name: string
          job_title: string
          phone: string
          email: string
          is_primary: boolean
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          customer_id: string
          name: string
          job_title?: string
          phone?: string
          email?: string
          is_primary?: boolean
        }
        Update: {
          name?: string
          job_title?: string
          phone?: string
          email?: string
          is_primary?: boolean
        }
        Relationships: []
      }
      leads: {
        Row: {
          id: string
          organization_id: string
          name: string
          phone: string
          email: string
          governorate: string
          source: 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'
          interest: string
          expected_value: number | null
          currency: string
          stage: 'new' | 'contacted' | 'site_visit' | 'quoted' | 'negotiation' | 'won' | 'lost'
          lost_reason: string
          expected_close_date: string | null
          customer_id: string | null
          notes: string
          closed_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          phone?: string
          email?: string
          governorate?: string
          source?: 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'
          interest?: string
          expected_value?: number | null
          currency?: string
          stage?: 'new' | 'contacted' | 'site_visit' | 'quoted' | 'negotiation' | 'won' | 'lost'
          lost_reason?: string
          expected_close_date?: string | null
          notes?: string
        }
        Update: {
          name?: string
          phone?: string
          email?: string
          governorate?: string
          source?: 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'
          interest?: string
          expected_value?: number | null
          currency?: string
          stage?: 'new' | 'contacted' | 'site_visit' | 'quoted' | 'negotiation' | 'won' | 'lost'
          lost_reason?: string
          expected_close_date?: string | null
          notes?: string
        }
        Relationships: []
      }
      lead_activities: {
        Row: {
          id: string
          organization_id: string
          lead_id: string
          activity_type: 'note' | 'call' | 'whatsapp' | 'visit' | 'email' | 'stage_change' | 'converted'
          body: string
          from_stage: string | null
          to_stage: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          organization_id: string
          lead_id: string
          activity_type: 'note' | 'call' | 'whatsapp' | 'visit' | 'email'
          body: string
        }
        Update: never
        Relationships: []
      }
      follow_ups: {
        Row: {
          id: string
          organization_id: string
          lead_id: string | null
          customer_id: string | null
          title: string
          note: string
          due_at: string
          status: 'pending' | 'done' | 'cancelled'
          completed_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          lead_id?: string | null
          customer_id?: string | null
          title: string
          note?: string
          due_at: string
        }
        Update: {
          title?: string
          note?: string
          due_at?: string
          status?: 'pending' | 'done' | 'cancelled'
        }
        Relationships: []
      }
      orders: {
        Row: {
          id: string
          organization_id: string
          user_id: string
          status: 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'
          total_amount: number
          shipping_address: string
          phone: string
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          user_id: string
          status?: 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'
          total_amount: number
          shipping_address: string
          phone: string
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          status?: 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'
          total_amount?: number
          shipping_address?: string
          phone?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'orders_user_id_fkey'
            columns: ['user_id']
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }
      order_items: {
        Row: {
          id: string
          organization_id: string
          order_id: string
          product_id: string
          quantity: number
          unit_price: number
        }
        Insert: {
          id?: string
          organization_id: string
          order_id: string
          product_id: string
          quantity: number
          unit_price: number
        }
        Update: {
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey'
            columns: ['order_id']
            referencedRelation: 'orders'
            referencedColumns: ['id']
          }
        ]
      }
      saved_calculations: {
        Row: {
          id: string
          organization_id: string
          user_id: string
          name: string
          input_data: Json
          result_data: Json
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          user_id: string
          name: string
          input_data: Json
          result_data: Json
          created_at?: string
        }
        Update: {
          name?: string
          input_data?: Json
          result_data?: Json
        }
        Relationships: []
      }
      // إعدادات هوية الشركة — صف واحد لكل مؤسسة (R4)
      company_settings: {
        Row: {
          organization_id: string
          name: string
          short_name: string
          logo_url: string
          favicon_url: string
          tagline: string
          description: string
          hero_title: string
          hero_subtitle: string
          about: string
          primary_color: string
          accent_color: string
          phone: string
          phone_alt: string
          whatsapp: string
          email: string
          website: string
          address: string
          city: string
          governorate: string
          working_hours: string
          social: Json
          solutions: Json
          services: Json
          stats: Json
          created_at: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          organization_id: string
          name?: string
          short_name?: string
          logo_url?: string
          favicon_url?: string
          tagline?: string
          description?: string
          hero_title?: string
          hero_subtitle?: string
          about?: string
          primary_color?: string
          accent_color?: string
          phone?: string
          phone_alt?: string
          whatsapp?: string
          email?: string
          website?: string
          address?: string
          city?: string
          governorate?: string
          working_hours?: string
          social?: Json
          solutions?: Json
          services?: Json
          stats?: Json
          updated_by?: string | null
        }
        Update: {
          name?: string
          short_name?: string
          logo_url?: string
          favicon_url?: string
          tagline?: string
          description?: string
          hero_title?: string
          hero_subtitle?: string
          about?: string
          primary_color?: string
          accent_color?: string
          phone?: string
          phone_alt?: string
          whatsapp?: string
          email?: string
          website?: string
          address?: string
          city?: string
          governorate?: string
          working_hours?: string
          social?: Json
          solutions?: Json
          services?: Json
          stats?: Json
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      // View للقراءة فقط فوق الجدول المشترك public.profiles
      profiles: {
        Row: {
          id: string
          email: string
          full_name: string
          phone: string | null
          created_at: string
        }
        Relationships: []
      }
      // View للقراءة فقط فوق الجدول المشترك public.organization_members
      memberships: {
        Row: {
          organization_id: string
          user_id: string
          role: string
        }
        Relationships: []
      }
      // تنبيهات نقص المخزون (المرحلة 3)
      low_stock_products: {
        Row: {
          id: string
          organization_id: string
          name: string
          sku: string | null
          category_id: string | null
          stock_quantity: number
          min_stock: number
          status: string
          is_out_of_stock: boolean
        }
        Relationships: []
      }
    }
    Functions: {
      is_org_admin: {
        Args: { org_id: string }
        Returns: boolean
      }
      can_manage_branding: {
        Args: { object_name: string }
        Returns: boolean
      }
      adjust_stock: {
        Args: {
          p_product_id: string
          p_quantity_change: number
          p_movement_type?: string
          p_note?: string
          p_unit_cost?: number | null
          p_reference_type?: string | null
          p_reference_id?: string | null
        }
        Returns: number
      }
      convert_lead_to_customer: {
        Args: { p_lead_id: string }
        Returns: string
      }
      set_stock: {
        Args: { p_product_id: string; p_new_quantity: number; p_note?: string }
        Returns: number
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
