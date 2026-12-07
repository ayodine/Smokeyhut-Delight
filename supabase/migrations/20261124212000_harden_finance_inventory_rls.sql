-- Ensure RLS is explicitly enabled and restrict finance & legacy inventory tables
-- strictly to authenticated Smokeyhut staff accounts (`public.is_staff()`), preventing
-- storefront customer accounts (`authenticated` without a `profiles.role`) or `anon`
-- clients from reading or modifying company financial and inventory records.

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restock_history ENABLE ROW LEVEL SECURITY;

-- Remove overly broad policies that allowed any authenticated customer account
DROP POLICY IF EXISTS "auth access" ON public.expenses;
DROP POLICY IF EXISTS "Staff manage expenses" ON public.expenses;

DROP POLICY IF EXISTS "auth access" ON public.expense_categories;
DROP POLICY IF EXISTS "Staff manage expense_categories" ON public.expense_categories;

DROP POLICY IF EXISTS "Auth users can manage inventory" ON public.inventory;
DROP POLICY IF EXISTS "Staff manage inventory" ON public.inventory;

DROP POLICY IF EXISTS "Authenticated users can manage inventory_logs" ON public.inventory_logs;
DROP POLICY IF EXISTS "Staff manage inventory_logs" ON public.inventory_logs;

DROP POLICY IF EXISTS "Auth users can manage restock_history" ON public.restock_history;
DROP POLICY IF EXISTS "Staff manage restock_history" ON public.restock_history;

-- Ensure authenticated & service_role retain table-level privileges governed by RLS
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expense_categories TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_logs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restock_history TO authenticated, service_role;

-- Create initplan-optimized staff-only policies (`(select public.is_staff())`)
CREATE POLICY "Staff manage expenses"
  ON public.expenses
  FOR ALL
  TO authenticated
  USING ((select public.is_staff()))
  WITH CHECK ((select public.is_staff()));

CREATE POLICY "Staff manage expense_categories"
  ON public.expense_categories
  FOR ALL
  TO authenticated
  USING ((select public.is_staff()))
  WITH CHECK ((select public.is_staff()));

CREATE POLICY "Staff manage inventory"
  ON public.inventory
  FOR ALL
  TO authenticated
  USING ((select public.is_staff()))
  WITH CHECK ((select public.is_staff()));

CREATE POLICY "Staff manage inventory_logs"
  ON public.inventory_logs
  FOR ALL
  TO authenticated
  USING ((select public.is_staff()))
  WITH CHECK ((select public.is_staff()));

CREATE POLICY "Staff manage restock_history"
  ON public.restock_history
  FOR ALL
  TO authenticated
  USING ((select public.is_staff()))
  WITH CHECK ((select public.is_staff()));
