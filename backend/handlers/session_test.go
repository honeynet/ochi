package handlers

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestEmailFromClaims(t *testing.T) {
	tests := []struct {
		name   string
		claims map[string]any
		want   string
		ok     bool
	}{
		{
			name:   "verified bool",
			claims: map[string]any{"email": "user@example.com", "email_verified": true},
			want:   "user@example.com",
			ok:     true,
		},
		{
			name:   "verified string",
			claims: map[string]any{"email": "user@example.com", "email_verified": "true"},
			want:   "user@example.com",
			ok:     true,
		},
		{
			name:   "missing email",
			claims: map[string]any{"email_verified": true},
			ok:     false,
		},
		{
			name:   "empty email",
			claims: map[string]any{"email": "", "email_verified": true},
			ok:     false,
		},
		{
			name:   "non-string email",
			claims: map[string]any{"email": 42, "email_verified": true},
			ok:     false,
		},
		{
			name:   "missing email_verified",
			claims: map[string]any{"email": "user@example.com"},
			ok:     false,
		},
		{
			name:   "unverified bool",
			claims: map[string]any{"email": "user@example.com", "email_verified": false},
			ok:     false,
		},
		{
			name:   "unverified string",
			claims: map[string]any{"email": "user@example.com", "email_verified": "false"},
			ok:     false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			email, ok := emailFromClaims(tc.claims)
			assert.Equal(t, tc.ok, ok)
			assert.Equal(t, tc.want, email)
		})
	}
}
