package utils

import "github.com/google/uuid"

// UUIDFilter turns an optional uuid query parameter, the nil uuid when it was
// left out, into the nullable argument the list queries take.
func UUIDFilter(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}

	return &id
}
