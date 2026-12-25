export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  api: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      audit_events: {
        Row: {
          action: string;
          actor_user_id: string | null;
          correlation_id: string;
          id: number;
          location_id: string | null;
          occurred_at: string;
          resource_id: string | null;
          resource_type: string;
          summary: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          action?: string | null;
          actor_user_id?: string | null;
          correlation_id?: string | null;
          id?: number | null;
          location_id?: string | null;
          occurred_at?: string | null;
          resource_id?: string | null;
          resource_type?: string | null;
          summary?: Json | null;
        };
        Update: {
          action?: string | null;
          actor_user_id?: string | null;
          correlation_id?: string | null;
          id?: number | null;
          location_id?: string | null;
          occurred_at?: string | null;
          resource_id?: string | null;
          resource_type?: string | null;
          summary?: Json | null;
        };
        Relationships: [];
      };
      my_profile: {
        Row: {
          created_at: string;
          display_name: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          display_name?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string | null;
          display_name?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      public_locations: {
        Row: {
          city: string;
          currency: string;
          locale: string;
          name: string;
          slug: string;
          time_zone: string;
        };
        ComputedFields: never;
        Insert: {
          city?: string | null;
          currency?: string | null;
          locale?: string | null;
          name?: string | null;
          slug?: string | null;
          time_zone?: string | null;
        };
        Update: {
          city?: string | null;
          currency?: string | null;
          locale?: string | null;
          name?: string | null;
          slug?: string | null;
          time_zone?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      end_demo: { Args: Record<PropertyKey, never>; Returns: undefined };
      list_staff: {
        Args: { p_location_id: string };
        Returns: {
          can_edit: boolean;
          can_refund: boolean;
          display_name: string;
          is_you: boolean;
          membership_id: string;
          role: string;
        }[];
      };
      my_access: {
        Args: Record<PropertyKey, never>;
        Returns: {
          capabilities: string[];
          city: string;
          currency: string;
          is_demo: boolean;
          location_id: string;
          name: string;
          role: string;
          slug: string;
          time_zone: string;
        }[];
      };
      my_demo: {
        Args: Record<PropertyKey, never>;
        Returns: {
          expires_at: string;
          writes_left: number;
        }[];
      };
      open_guest_account: { Args: Record<PropertyKey, never>; Returns: string };
      reset_demo: { Args: Record<PropertyKey, never>; Returns: undefined };
      set_staff_role: {
        Args: {
          p_can_refund?: boolean;
          p_location_id: string;
          p_membership_id: string;
          p_role?: string;
        };
        Returns: undefined;
      };
      start_demo: { Args: Record<PropertyKey, never>; Returns: string };
      switch_demo_role: { Args: { p_location_slug: string; p_role: string }; Returns: undefined };
      update_my_profile: { Args: { p_display_name: string }; Returns: undefined };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "api">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  api: {
    Enums: {},
  },
} as const;
