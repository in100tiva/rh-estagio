package admin

import (
	"time"

	"go.laravel.com/web"

	"app/services"
)

// Events transmite atualizações em tempo real do painel administrativo via Server-Sent Events (SSE).
func Events(r *web.Request) *web.Response {
	return web.StreamEvents(func(send func(web.Event) error) error {
		svc := services.From(r)
		if svc == nil || svc.Events == nil {
			return nil
		}

		ch, unsub := svc.Events.Subscribe()
		defer unsub()

		if err := send(web.Event{Name: "connected", Data: "ok"}); err != nil {
			return err
		}

		ticker := time.NewTicker(25 * time.Second)
		defer ticker.Stop()

		for {
			select {
			case <-r.Done():
				return nil
			case <-ticker.C:
				if err := send(web.Event{Name: "ping", Data: "ok"}); err != nil {
					return err
				}
			case ev, ok := <-ch:
				if !ok {
					return nil
				}
				if err := send(web.Event{Name: "update", Data: ev}); err != nil {
					return err
				}
			}
		}
	}).
		WithHeader("Cache-Control", "no-cache").
		WithHeader("X-Accel-Buffering", "no")
}
