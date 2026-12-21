export const PQR_REFERENCE = {
  "types": [
    {
      "code": "peticion",
      "title_en": "Petition",
      "title_es": "Petición",
      "sort_order": 1
    },
    {
      "code": "queja",
      "title_en": "Complaint",
      "title_es": "Queja",
      "sort_order": 2
    },
    {
      "code": "reclamo",
      "title_en": "Claim",
      "title_es": "Reclamo",
      "sort_order": 3
    },
    {
      "code": "sugerencia",
      "title_en": "Suggestion",
      "title_es": "Sugerencia",
      "sort_order": 4
    }
  ],
  "messageMetadata": {
    "take": {
      "author_type": "system",
      "visibility": "internal"
    },
    "note": {
      "author_type": "admin",
      "visibility": "internal"
    },
    "reply": {
      "author_type": "admin",
      "visibility": "customer"
    },
    "ask_customer": {
      "author_type": "admin",
      "visibility": "customer"
    },
    "ask_rider": {
      "author_type": "admin",
      "visibility": "rider"
    },
    "resolve": {
      "author_type": "admin",
      "visibility": "customer"
    },
    "close": {
      "author_type": "system",
      "visibility": "customer"
    },
    "customer_reply": {
      "author_type": "customer",
      "visibility": "customer"
    },
    "rider_reply": {
      "author_type": "rider",
      "visibility": "rider"
    }
  },
  "systemMessages": {
    "take": "Caso tomado",
    "close": "Caso cerrado"
  }
} as const;
