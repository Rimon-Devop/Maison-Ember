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
      public_documents: {
        Row: {
          content: NonNullable<Json>;
          currency: string | null;
          key: string;
          kind: string;
          locale: string;
          location_slug: string | null;
          number: number;
          published_at: string;
          sold_out: string[] | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_locations: {
        Row: {
          access_note: string;
          booking_window_days: number;
          city: string;
          confirm_manually: boolean;
          currency: string;
          deposit_from: number;
          deposit_minor: number;
          hours: NonNullable<Json>;
          intro: string;
          locale: string;
          location_id: string;
          max_party: number;
          min_notice_minutes: number;
          name: string;
          seating_minutes: number;
          slot_minutes: number;
          slug: string;
          table_orders: boolean;
          takes_bookings: boolean | null;
          takes_orders: boolean;
          time_zone: string;
        };
        ComputedFields: never;
        Insert: {
          access_note?: string | null;
          booking_window_days?: number | null;
          city?: string | null;
          confirm_manually?: boolean | null;
          currency?: string | null;
          deposit_from?: number | null;
          deposit_minor?: number | null;
          hours?: never;
          intro?: string | null;
          locale?: string | null;
          location_id?: string | null;
          max_party?: number | null;
          min_notice_minutes?: number | null;
          name?: string | null;
          seating_minutes?: number | null;
          slot_minutes?: number | null;
          slug?: string | null;
          table_orders?: boolean | null;
          takes_bookings?: never;
          takes_orders?: boolean | null;
          time_zone?: string | null;
        };
        Update: {
          access_note?: string | null;
          booking_window_days?: number | null;
          city?: string | null;
          confirm_manually?: boolean | null;
          currency?: string | null;
          deposit_from?: number | null;
          deposit_minor?: number | null;
          hours?: never;
          intro?: string | null;
          locale?: string | null;
          location_id?: string | null;
          max_party?: number | null;
          min_notice_minutes?: number | null;
          name?: string | null;
          seating_minutes?: number | null;
          slot_minutes?: number | null;
          slug?: string | null;
          table_orders?: boolean | null;
          takes_bookings?: never;
          takes_orders?: boolean | null;
          time_zone?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: undefined };
      accept_offer: { Args: { p_token: string }; Returns: Json };
      add_closure: {
        Args: {
          p_from: string;
          p_keep_bookings: boolean;
          p_location_id: string;
          p_reason: string;
          p_to: string;
        };
        Returns: string;
      };
      add_payment: {
        Args: {
          p_amount: number;
          p_bill_id: string;
          p_code?: string;
          p_items: string[];
          p_key: string;
          p_method: string;
          p_received: number;
          p_version: number;
        };
        Returns: undefined;
      };
      add_reservation: {
        Args: {
          p_email: string;
          p_guests: number;
          p_key: string;
          p_location_id: string;
          p_name: string;
          p_note: string;
          p_phone: string;
          p_starts_at: string;
          p_table_ids: string[];
          p_walk_in: boolean;
        };
        Returns: string;
      };
      add_table_group: {
        Args: { p_location_id: string; p_max: number; p_min: number; p_table_ids: string[] };
        Returns: string;
      };
      adjust_stock: {
        Args: {
          p_ingredient_id: string;
          p_key: string;
          p_kind: string;
          p_quantity: number;
          p_reason: string;
          p_unit: string;
        };
        Returns: undefined;
      };
      block_tables: {
        Args: {
          p_from: string;
          p_location_id: string;
          p_reason: string;
          p_table_ids: string[];
          p_to: string;
        };
        Returns: string;
      };
      cancel_booking: { Args: { p_token: string; p_version: number }; Returns: Json };
      cancel_order: { Args: { p_token: string; p_version: number }; Returns: Json };
      check_payment: { Args: { p_kind: string; p_token: string }; Returns: Json };
      check_voucher: { Args: { p_code: string; p_location_id: string }; Returns: Json };
      claim_link: { Args: { p_token: string }; Returns: undefined };
      close_bill: { Args: { p_bill_id: string; p_version: number }; Returns: undefined };
      close_waitlist_entry: { Args: { p_entry_id: string; p_version: number }; Returns: undefined };
      copy_menu: {
        Args: { p_document_id: string; p_from_document_id: string; p_version: number };
        Returns: undefined;
      };
      correct_reservation: {
        Args: { p_reason: string; p_reservation_id: string; p_status: string; p_version: number };
        Returns: undefined;
      };
      create_booking: {
        Args: {
          p_agreed: boolean;
          p_email: string;
          p_guests: number;
          p_key: string;
          p_location_id: string;
          p_name: string;
          p_note: string;
          p_phone: string;
          p_starts_at: string;
        };
        Returns: Json;
      };
      create_location: {
        Args: {
          p_city: string;
          p_currency: string;
          p_locale: string;
          p_name: string;
          p_org_id: string;
          p_slug: string;
          p_time_zone: string;
        };
        Returns: string;
      };
      deactivate_staff: { Args: { p_membership_id: string; p_org_id: string }; Returns: undefined };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      dismiss_ticket: { Args: { p_order_id: string }; Returns: undefined };
      end_demo: { Args: Record<PropertyKey, never>; Returns: undefined };
      export_report: {
        Args: {
          p_currency?: string;
          p_from: string;
          p_location_id?: string;
          p_table: string;
          p_to: string;
        };
        Returns: string;
      };
      find_new_times: {
        Args: { p_date: string; p_guests: number; p_token: string };
        Returns: Json;
      };
      find_pickup_times: { Args: { p_date: string; p_location_id: string }; Returns: Json };
      find_staff_times: {
        Args: {
          p_date: string;
          p_guests: number;
          p_location_id: string;
          p_reservation_id?: string;
        };
        Returns: Json;
      };
      find_times: {
        Args: { p_date: string; p_guests: number; p_location_id: string };
        Returns: Json;
      };
      get_bill: { Args: { p_bill_id: string }; Returns: Json };
      get_document: {
        Args: { p_document_id: string };
        Returns: {
          changed: boolean;
          content: Json;
          history: Json;
          problems: string[];
          published_number: number;
          sold_out: string[];
          version: number;
        }[];
      };
      get_floor: { Args: { p_at: string; p_location_id: string }; Returns: Json };
      get_location: {
        Args: { p_location_id: string };
        Returns: {
          access_note: string;
          booking_window_days: number;
          city: string;
          closures: Json;
          confirm_manually: boolean;
          currency: string;
          hours: Json;
          identity_locked: boolean;
          intro: string;
          locale: string;
          max_party: number;
          min_notice_minutes: number;
          name: string;
          publish_problems: string[];
          published: boolean;
          seating_minutes: number;
          slot_minutes: number;
          slug: string;
          time_zone: string;
          turnover_minutes: number;
          version: number;
        }[];
      };
      get_notifications: {
        Args: { p_before?: number; p_location_id: string; p_status?: string };
        Returns: Json;
      };
      get_offers: { Args: { p_location_id: string }; Returns: Json };
      get_order: { Args: { p_order_id: string }; Returns: Json };
      get_ordering: { Args: { p_location_id: string }; Returns: Json };
      get_payments: { Args: { p_location_id: string }; Returns: Json };
      get_photo: {
        Args: { p_photo_id: string };
        Returns: {
          alt: string;
          file: string;
        }[];
      };
      get_purchases: { Args: { p_location_id: string }; Returns: Json };
      get_report: {
        Args: { p_currency?: string; p_from: string; p_location_id?: string; p_to: string };
        Returns: Json;
      };
      get_reservation: { Args: { p_reservation_id: string }; Returns: Json };
      get_stock: { Args: { p_location_id: string }; Returns: Json };
      get_till: { Args: { p_location_id: string }; Returns: Json };
      get_till_menu: { Args: { p_location_id: string }; Returns: Json };
      get_voucher: { Args: { p_voucher_id: string }; Returns: Json };
      invite_staff: {
        Args: {
          p_can_refund?: boolean;
          p_display_name: string;
          p_email: string;
          p_location_id: string;
          p_role: string;
        };
        Returns: string;
      };
      issue_voucher: {
        Args: {
          p_amount: number;
          p_key: string;
          p_last_day: string;
          p_location_id: string;
          p_note: string;
        };
        Returns: Json;
      };
      join_waitlist: {
        Args: {
          p_agreed: boolean;
          p_date: string;
          p_earliest: string;
          p_email: string;
          p_guests: number;
          p_latest: string;
          p_location_id: string;
          p_name: string;
          p_phone: string;
        };
        Returns: Json;
      };
      leave_waitlist: { Args: { p_token: string }; Returns: undefined };
      list_documents: {
        Args: { p_location_id: string };
        Returns: {
          changed: boolean;
          document_id: string;
          key: string;
          kind: string;
          locale: string;
          published_at: string;
          published_number: number;
          version: number;
        }[];
      };
      list_inquiries: { Args: { p_location_id: string }; Returns: Json };
      list_invitations: {
        Args: { p_location_id: string };
        Returns: {
          display_name: string;
          email: string;
          expires_at: string;
          invitation_id: string;
          role: string;
        }[];
      };
      list_locations: {
        Args: { p_org_id: string };
        Returns: {
          city: string;
          currency: string;
          days_open: number;
          location_id: string;
          name: string;
          slug: string;
          staff_count: number;
          status: string;
          time_zone: string;
          version: number;
        }[];
      };
      list_messages: { Args: { p_location_id: string }; Returns: Json };
      list_movements: {
        Args: { p_before: number; p_ingredient_id: string; p_location_id: string };
        Returns: Json;
      };
      list_orders: { Args: { p_date: string; p_location_id: string }; Returns: Json };
      list_photos: {
        Args: { p_location_id: string };
        Returns: {
          alt: string;
          height: number;
          id: string;
          rights_note: string;
          status: string;
          uploaded: boolean;
          width: number;
        }[];
      };
      list_reservations: {
        Args: { p_days: number; p_from: string; p_location_id: string };
        Returns: Json;
      };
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
      list_tickets: { Args: { p_location_id: string }; Returns: Json };
      list_waitlist: { Args: { p_location_id: string }; Returns: Json };
      mark_dish: { Args: { p_done: boolean; p_line_id: string }; Returns: undefined };
      move_bill: {
        Args: { p_bill_id: string; p_table_id: string; p_version: number };
        Returns: undefined;
      };
      move_booking: {
        Args: { p_guests: number; p_starts_at: string; p_token: string; p_version: number };
        Returns: Json;
      };
      move_reservation: {
        Args: {
          p_guests: number;
          p_reservation_id: string;
          p_starts_at: string;
          p_table_ids: string[];
          p_version: number;
        };
        Returns: undefined;
      };
      my_access: {
        Args: Record<PropertyKey, never>;
        Returns: {
          capabilities: string[];
          city: string;
          currency: string;
          is_demo: boolean;
          locale: string;
          location_id: string;
          name: string;
          org_id: string;
          published: boolean;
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
      my_preferences: { Args: Record<PropertyKey, never>; Returns: Json };
      my_second_step: { Args: Record<PropertyKey, never>; Returns: string };
      my_visits: { Args: Record<PropertyKey, never>; Returns: Json };
      my_vouchers: { Args: Record<PropertyKey, never>; Returns: Json };
      offer_table: {
        Args: { p_entry_id: string; p_minutes: number; p_starts_at: string; p_version: number };
        Returns: undefined;
      };
      open_booking: { Args: { p_token: string }; Returns: Json };
      open_guest_account: { Args: Record<PropertyKey, never>; Returns: string };
      open_order: { Args: { p_token: string }; Returns: Json };
      open_table: { Args: { p_code: string }; Returns: Json };
      open_waitlist: { Args: { p_token: string }; Returns: Json };
      order_menu: { Args: { p_location_id: string }; Returns: Json };
      pay: { Args: { p_key: string; p_kind: string; p_token: string }; Returns: Json };
      pay_with_voucher: { Args: { p_code: string; p_key: string; p_token: string }; Returns: Json };
      place_order: {
        Args: {
          p_agreed: boolean;
          p_code?: string;
          p_email: string;
          p_key: string;
          p_lines: Json;
          p_location_id: string;
          p_name: string;
          p_note: string;
          p_phone: string;
          p_pickup_at: string;
          p_quote: string;
          p_table: string;
        };
        Returns: Json;
      };
      preview_invitation: {
        Args: { p_token: string };
        Returns: {
          city: string;
          restaurant: string;
          right_account: boolean;
          role: string;
        }[];
      };
      publish_document: { Args: { p_document_id: string; p_version: number }; Returns: number };
      quote_order: {
        Args: { p_at_table?: boolean; p_code?: string; p_lines: Json; p_location_id: string };
        Returns: Json;
      };
      quote_till_order: {
        Args: { p_code?: string; p_lines: Json; p_location_id: string; p_rate?: number };
        Returns: Json;
      };
      receive_purchase: {
        Args: { p_key: string; p_lines: Json; p_note: string; p_purchase_id: string };
        Returns: undefined;
      };
      refund_online_payment: {
        Args: { p_amount: number; p_key: string; p_payment_id: string; p_reason: string };
        Returns: undefined;
      };
      refund_payment: {
        Args: { p_amount: number; p_key: string; p_payment_id: string; p_reason: string };
        Returns: undefined;
      };
      release_block: { Args: { p_block_id: string; p_location_id: string }; Returns: undefined };
      remove_closure: { Args: { p_closure_id: string; p_location_id: string }; Returns: undefined };
      remove_table_group: {
        Args: { p_group_id: string; p_location_id: string };
        Returns: undefined;
      };
      renew_table_code: { Args: { p_location_id: string; p_table_id: string }; Returns: undefined };
      reset_demo: { Args: Record<PropertyKey, never>; Returns: undefined };
      restore_document: {
        Args: { p_document_id: string; p_number: number; p_version: number };
        Returns: number;
      };
      retry_notification: {
        Args: { p_location_id: string; p_message_id: number };
        Returns: string;
      };
      revoke_invitation: {
        Args: { p_invitation_id: string; p_location_id: string };
        Returns: undefined;
      };
      save_area: {
        Args: { p_area_id: string; p_location_id: string; p_name: string };
        Returns: string;
      };
      save_deposit: {
        Args: { p_amount: number; p_from: number; p_location_id: string; p_version: number };
        Returns: undefined;
      };
      save_document: {
        Args: { p_content: Json; p_document_id: string; p_version: number };
        Returns: undefined;
      };
      save_ingredient: {
        Args: {
          p_archived: boolean;
          p_ingredient_id: string;
          p_location_id: string;
          p_name: string;
          p_threshold: number;
          p_unit: string;
          p_version: number;
        };
        Returns: string;
      };
      save_location_details: {
        Args: {
          p_access_note: string;
          p_booking_window_days: number;
          p_intro: string;
          p_location_id: string;
          p_max_party: number;
          p_min_notice_minutes: number;
          p_version: number;
        };
        Returns: undefined;
      };
      save_location_identity: {
        Args: {
          p_city: string;
          p_currency: string;
          p_locale: string;
          p_location_id: string;
          p_name: string;
          p_time_zone: string;
          p_version: number;
        };
        Returns: undefined;
      };
      save_offer: {
        Args: {
          p_active: boolean;
          p_channels: string[];
          p_code: string;
          p_dishes: string[];
          p_first_day: string;
          p_last_day: string;
          p_listed: boolean;
          p_location_id: string;
          p_max_uses: number;
          p_name: string;
          p_offer_id: string;
          p_rate: number;
          p_version: number;
        };
        Returns: string;
      };
      save_ordering: {
        Args: {
          p_lead_minutes: number;
          p_location_id: string;
          p_per_slot: number;
          p_table_orders: boolean;
          p_takes_orders: boolean;
          p_tax_rate: number;
          p_version: number;
        };
        Returns: undefined;
      };
      save_preferences: {
        Args: { p_guests: number; p_location_id: string; p_note: string };
        Returns: undefined;
      };
      save_purchase: {
        Args: {
          p_expected_on: string;
          p_lines: Json;
          p_location_id: string;
          p_note: string;
          p_purchase_id: string;
          p_supplier_id: string;
          p_version: number;
        };
        Returns: string;
      };
      save_recipe: {
        Args: { p_item_id: string; p_lines: Json; p_location_id: string; p_number: number };
        Returns: undefined;
      };
      save_service_hours: {
        Args: {
          p_hours: Json;
          p_location_id: string;
          p_seating_minutes: number;
          p_slot_minutes: number;
          p_turnover_minutes: number;
          p_version: number;
        };
        Returns: undefined;
      };
      save_supplier: {
        Args: {
          p_active: boolean;
          p_email: string;
          p_location_id: string;
          p_name: string;
          p_note: string;
          p_phone: string;
          p_supplier_id: string;
          p_version: number;
        };
        Returns: string;
      };
      save_table: {
        Args: {
          p_active: boolean;
          p_area_id: string;
          p_auto_book: boolean;
          p_code: string;
          p_location_id: string;
          p_max: number;
          p_min: number;
          p_shape: string;
          p_table_id: string;
          p_version: number;
          p_x: number;
          p_y: number;
        };
        Returns: string;
      };
      save_voucher: { Args: { p_code: string }; Returns: Json };
      send_event_inquiry: {
        Args: {
          p_agreed: boolean;
          p_budget_minor: number;
          p_date: string;
          p_details: string;
          p_email: string;
          p_format: string;
          p_guests: number;
          p_location_id: string;
          p_name: string;
          p_phone: string;
        };
        Returns: undefined;
      };
      send_message: {
        Args: {
          p_agreed: boolean;
          p_email: string;
          p_location_id: string;
          p_message: string;
          p_name: string;
        };
        Returns: undefined;
      };
      send_till_order: {
        Args: {
          p_bill_id: string;
          p_code?: string;
          p_guests: number;
          p_key: string;
          p_lines: Json;
          p_location_id: string;
          p_name: string;
          p_note: string;
          p_quote: string;
          p_rate?: number;
          p_ready_minutes: number;
          p_reason?: string;
          p_table_id: string;
        };
        Returns: string;
      };
      set_location_status: {
        Args: { p_location_id: string; p_status: string; p_version: number };
        Returns: undefined;
      };
      set_manual_confirmation: {
        Args: { p_location_id: string; p_manual: boolean; p_version: number };
        Returns: undefined;
      };
      set_message_status: {
        Args: { p_location_id: string; p_message_id: string; p_status: string; p_version: number };
        Returns: undefined;
      };
      set_notifications_failing: {
        Args: { p_failing: boolean; p_location_id: string };
        Returns: undefined;
      };
      set_order_status: {
        Args: { p_order_id: string; p_reason: string; p_status: string; p_version: number };
        Returns: undefined;
      };
      set_payment_scenario: {
        Args: { p_location_id: string; p_scenario: string };
        Returns: undefined;
      };
      set_photo_status: {
        Args: { p_location_id: string; p_photo_id: string; p_status: string };
        Returns: undefined;
      };
      set_purchase_status: {
        Args: { p_purchase_id: string; p_status: string; p_version: number };
        Returns: undefined;
      };
      set_reservation_status: {
        Args: { p_reason: string; p_reservation_id: string; p_status: string; p_version: number };
        Returns: undefined;
      };
      set_sold_out: {
        Args: { p_item_id: string; p_location_id: string; p_sold_out: boolean };
        Returns: undefined;
      };
      set_staff_role: {
        Args: {
          p_can_refund?: boolean;
          p_location_id: string;
          p_membership_id: string;
          p_role?: string;
        };
        Returns: undefined;
      };
      set_voucher: {
        Args: { p_active: boolean; p_version: number; p_voucher_id: string };
        Returns: undefined;
      };
      start_demo: { Args: Record<PropertyKey, never>; Returns: string };
      switch_demo_role: { Args: { p_location_slug: string; p_role: string }; Returns: undefined };
      update_inquiry: {
        Args: {
          p_inquiry_id: string;
          p_note: string;
          p_quote_minor: number;
          p_stage: string;
          p_version: number;
        };
        Returns: undefined;
      };
      update_my_profile: { Args: { p_display_name: string }; Returns: undefined };
      upload_photo: {
        Args: { p_alt: string; p_file: string; p_location_id: string; p_rights_note: string };
        Returns: string;
      };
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
