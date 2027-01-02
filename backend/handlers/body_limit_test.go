package handlers

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/jwtauth/v5"
	"github.com/honeynet/ochi/backend/repos"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func withAuthUser(t *testing.T, r *http.Request, userID string) *http.Request {
	t.Helper()
	tokenAuth := jwtauth.New("HS256", []byte("test-secret"), nil)
	token, _, err := tokenAuth.Encode(map[string]any{"user_id": userID})
	require.NoError(t, err)
	return r.WithContext(jwtauth.NewContext(r.Context(), token, nil))
}

func withIDParam(r *http.Request, id string) *http.Request {
	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("id", id)
	return r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))
}

func oversizedJSON(field string, limit int) []byte {
	var b bytes.Buffer
	b.WriteString(`{"` + field + `":"`)
	b.Write(bytes.Repeat([]byte("a"), limit+1))
	b.WriteString(`"}`)
	return b.Bytes()
}

func TestHandlers_RejectOversizedBodies(t *testing.T) {
	db, err := sqlx.Connect("sqlite", filepath.Join(t.TempDir(), "test.db"))
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	qRepo, err := repos.NewQueryRepo(db)
	require.NoError(t, err)
	q, err := qRepo.Create(testUserID, "tcp.port == 22", "ssh", true, nil)
	require.NoError(t, err)

	h := &Handlers{Queries: qRepo}

	tests := []struct {
		name    string
		handler http.HandlerFunc
		method  string
		target  string
		id      string
		body    []byte
		want    int
	}{
		{
			name:    "CreateEvent_TooLarge",
			handler: h.CreateEvent,
			method:  http.MethodPost,
			target:  "/api/events",
			body:    oversizedJSON("payload", PublishMaxBodyBytes),
			want:    http.StatusRequestEntityTooLarge,
		},
		{
			name:    "CreateEvent_MalformedJSON",
			handler: h.CreateEvent,
			method:  http.MethodPost,
			target:  "/api/events",
			body:    []byte(`{invalid`),
			want:    http.StatusBadRequest,
		},
		{
			name:    "CreateQuery_TooLarge",
			handler: h.CreateQuery,
			method:  http.MethodPost,
			target:  "/api/queries",
			body:    oversizedJSON("content", maxQueryBodyBytes),
			want:    http.StatusRequestEntityTooLarge,
		},
		{
			name:    "UpdateQuery_TooLarge",
			handler: h.UpdateQuery,
			method:  http.MethodPatch,
			target:  "/api/queries/" + q.ID,
			id:      q.ID,
			body:    oversizedJSON("content", maxQueryBodyBytes),
			want:    http.StatusRequestEntityTooLarge,
		},
		{
			name:    "AddSensor_TooLarge",
			handler: h.AddSensor,
			method:  http.MethodPost,
			target:  "/api/sensors",
			body:    oversizedJSON("name", maxSensorBodyBytes),
			want:    http.StatusRequestEntityTooLarge,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			r := httptest.NewRequest(tc.method, tc.target, bytes.NewReader(tc.body))
			r = withAuthUser(t, r, testUserID)
			if tc.id != "" {
				r = withIDParam(r, tc.id)
			}
			tc.handler(w, r)
			assert.Equal(t, tc.want, w.Code)
		})
	}
}
