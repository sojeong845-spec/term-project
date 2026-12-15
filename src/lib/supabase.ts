import { createClient } from "@supabase/supabase-js";

export interface Database {
  public: {
    Tables: {
      categories: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      resources: {
        Row: {
          id: string;
          user_id: string;
          category_id: string;
          title: string;
          description: string;
          url: string;
          type: string;
          favorite: boolean;
          image_path: string | null;
          document_name: string | null;
          document_extension: string | null;
          document_size: number | null;
          document_path: string | null;
          legacy_id: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          category_id: string;
          title: string;
          description?: string;
          url?: string;
          type: string;
          favorite?: boolean;
          image_path?: string | null;
          document_name?: string | null;
          document_extension?: string | null;
          document_size?: number | null;
          document_path?: string | null;
          legacy_id?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          category_id?: string;
          title?: string;
          description?: string;
          url?: string;
          type?: string;
          favorite?: boolean;
          image_path?: string | null;
          document_name?: string | null;
          document_extension?: string | null;
          document_size?: number | null;
          document_path?: string | null;
          legacy_id?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resources_category_owner_fkey";
            columns: ["category_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || "";
const supabasePublicKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || "";

const isValidSupabaseUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

export const supabaseConfigIssues: string[] = [];

if (!isValidSupabaseUrl(supabaseUrl)) {
  supabaseConfigIssues.push("VITE_SUPABASE_URL이 없거나 올바른 URL이 아닙니다.");
}

if (!supabasePublicKey || supabasePublicKey.includes("YOUR_")) {
  supabaseConfigIssues.push(
    "VITE_SUPABASE_ANON_KEY에 Supabase 공개용 키를 입력해야 합니다."
  );
}

export const supabase =
  supabaseConfigIssues.length === 0
    ? createClient<Database>(supabaseUrl, supabasePublicKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
