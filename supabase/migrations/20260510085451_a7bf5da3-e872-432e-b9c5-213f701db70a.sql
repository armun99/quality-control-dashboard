
-- Roles enum
CREATE TYPE public.app_role AS ENUM ('manager', 'qc_expert', 'support_agent');
CREATE TYPE public.review_status AS ENUM ('approved', 'warning', 'critical', 'needs_training');
CREATE TYPE public.conversation_status AS ENUM ('pending', 'reviewed', 'in_progress');
CREATE TYPE public.channel_type AS ENUM ('chat', 'email', 'phone', 'whatsapp', 'instagram', 'telegram');

-- Profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- User roles
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);

-- Conversations
CREATE TABLE public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT NOT NULL,
  customer_id TEXT,
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel channel_type NOT NULL DEFAULT 'chat',
  subject TEXT,
  transcript JSONB NOT NULL DEFAULT '[]'::jsonb,
  status conversation_status NOT NULL DEFAULT 'pending',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Reviews
CREATE TABLE public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professionalism INT NOT NULL CHECK (professionalism BETWEEN 1 AND 10),
  accuracy INT NOT NULL CHECK (accuracy BETWEEN 1 AND 10),
  empathy INT NOT NULL CHECK (empathy BETWEEN 1 AND 10),
  resolution INT NOT NULL CHECK (resolution BETWEEN 1 AND 10),
  response_speed INT NOT NULL CHECK (response_speed BETWEEN 1 AND 10),
  final_score NUMERIC(4,2) NOT NULL,
  status review_status NOT NULL DEFAULT 'approved',
  qc_notes TEXT,
  internal_notes TEXT,
  improvement_suggestions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Notifications
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  link TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- has_role function (security definer)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.get_my_roles()
RETURNS SETOF app_role
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.user_roles WHERE user_id = auth.uid()
$$;

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.email
  );
  -- Default role: support_agent
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'support_agent'));
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER reviews_updated_at BEFORE UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "Anyone authenticated can view profiles" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE POLICY "Managers can update any profile" ON public.profiles FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Managers can insert profiles" ON public.profiles FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'manager'));

-- user_roles policies
CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Managers manage roles" ON public.user_roles FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'manager')) WITH CHECK (public.has_role(auth.uid(), 'manager'));

-- Conversations policies
CREATE POLICY "Agents view own conversations" ON public.conversations FOR SELECT TO authenticated USING (
  agent_id = auth.uid() OR public.has_role(auth.uid(), 'qc_expert') OR public.has_role(auth.uid(), 'manager')
);
CREATE POLICY "QC and managers manage conversations" ON public.conversations FOR ALL TO authenticated USING (
  public.has_role(auth.uid(), 'qc_expert') OR public.has_role(auth.uid(), 'manager')
) WITH CHECK (
  public.has_role(auth.uid(), 'qc_expert') OR public.has_role(auth.uid(), 'manager')
);

-- Reviews policies
CREATE POLICY "Agents view own reviews" ON public.reviews FOR SELECT TO authenticated USING (
  agent_id = auth.uid() OR reviewer_id = auth.uid() OR public.has_role(auth.uid(), 'manager')
);
CREATE POLICY "QC creates reviews" ON public.reviews FOR INSERT TO authenticated WITH CHECK (
  reviewer_id = auth.uid() AND (public.has_role(auth.uid(), 'qc_expert') OR public.has_role(auth.uid(), 'manager'))
);
CREATE POLICY "QC updates own reviews" ON public.reviews FOR UPDATE TO authenticated USING (
  reviewer_id = auth.uid() OR public.has_role(auth.uid(), 'manager')
);
CREATE POLICY "Managers delete reviews" ON public.reviews FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'manager'));

-- Notifications policies
CREATE POLICY "Users view own notifications" ON public.notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users update own notifications" ON public.notifications FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "System inserts notifications" ON public.notifications FOR INSERT TO authenticated WITH CHECK (true);

-- Indexes
CREATE INDEX idx_conversations_agent ON public.conversations(agent_id);
CREATE INDEX idx_conversations_status ON public.conversations(status);
CREATE INDEX idx_reviews_agent ON public.reviews(agent_id);
CREATE INDEX idx_reviews_reviewer ON public.reviews(reviewer_id);
CREATE INDEX idx_reviews_conversation ON public.reviews(conversation_id);
-- Create period_type enum
CREATE TYPE public.period_type AS ENUM ('daily', 'weekly');

-- Create agent_evaluations table
CREATE TABLE public.agent_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  evaluator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_type period_type NOT NULL DEFAULT 'daily',
  period_date DATE NOT NULL,
  professionalism INT NOT NULL CHECK (professionalism BETWEEN 1 AND 10),
  accuracy INT NOT NULL CHECK (accuracy BETWEEN 1 AND 10),
  empathy INT NOT NULL CHECK (empathy BETWEEN 1 AND 10),
  resolution INT NOT NULL CHECK (resolution BETWEEN 1 AND 10),
  response_speed INT NOT NULL CHECK (response_speed BETWEEN 1 AND 10),
  final_score NUMERIC(4,2) NOT NULL,
  notes TEXT,
  internal_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(agent_id, period_type, period_date)
);

-- Indexes
CREATE INDEX idx_agent_evaluations_agent ON public.agent_evaluations(agent_id);
CREATE INDEX idx_agent_evaluations_evaluator ON public.agent_evaluations(evaluator_id);
CREATE INDEX idx_agent_evaluations_date ON public.agent_evaluations(period_date DESC);

-- Updated_at trigger
CREATE TRIGGER agent_evaluations_updated_at 
  BEFORE UPDATE ON public.agent_evaluations 
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.agent_evaluations ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Agents can view only their own evaluations
CREATE POLICY "Agents view own evaluations" 
  ON public.agent_evaluations FOR SELECT TO authenticated 
  USING (
    agent_id = auth.uid() 
    OR public.has_role(auth.uid(), 'qc_expert') 
    OR public.has_role(auth.uid(), 'manager')
  );

-- QC and Managers can insert evaluations
CREATE POLICY "QC and managers create evaluations" 
  ON public.agent_evaluations FOR INSERT TO authenticated 
  WITH CHECK (
    evaluator_id = auth.uid() 
    AND (public.has_role(auth.uid(), 'qc_expert') OR public.has_role(auth.uid(), 'manager'))
  );

-- QC can update their own evaluations, managers can update all
CREATE POLICY "QC updates own evaluations, managers update all" 
  ON public.agent_evaluations FOR UPDATE TO authenticated 
  USING (
    evaluator_id = auth.uid() OR public.has_role(auth.uid(), 'manager')
  );

-- Managers can delete evaluations
CREATE POLICY "Managers delete evaluations" 
  ON public.agent_evaluations FOR DELETE TO authenticated 
  USING (public.has_role(auth.uid(), 'manager'));