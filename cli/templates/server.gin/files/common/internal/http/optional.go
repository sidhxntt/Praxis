package httpx

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"
)

// Optional is a field of a PATCH body: Set when the body has it, Null when it is
// null (which clears an optional field), Value otherwise.
type Optional[T any] struct {
	Set   bool
	Null  bool
	Value T
}

// UnmarshalJSON records that the field was sent.
func (o *Optional[T]) UnmarshalJSON(data []byte) error {
	o.Set = true
	if bytes.Equal(bytes.TrimSpace(data), []byte("null")) {
		o.Null = true
		return nil
	}
	return json.Unmarshal(data, &o.Value)
}

// CheckText adds a problem to details when value is not minimum to maximum characters long.
func CheckText(details Details, field, value string, minimum, maximum int) {
	length := utf8.RuneCountInString(value)
	switch {
	case length < minimum && minimum == 1:
		details[field] = append(details[field], "Is required.")
	case length < minimum:
		details[field] = append(details[field], fmt.Sprintf("Must be at least %d characters.", minimum))
	case length > maximum:
		details[field] = append(details[field], fmt.Sprintf("Must be at most %d characters.", maximum))
	}
}

// CheckValue adds a problem to details when value fails a validator tag (uuid, email, ...).
func CheckValue(details Details, field string, value any, tag string) {
	engine, ok := binding.Validator.Engine().(*validator.Validate)
	if !ok {
		return
	}
	if err := engine.Var(value, tag); err != nil {
		var invalid validator.ValidationErrors
		if ok := asValidation(err, &invalid); ok && len(invalid) > 0 {
			details[field] = append(details[field], describe(invalid[0]))
			return
		}
		details[field] = append(details[field], "Is invalid.")
	}
}

func asValidation(err error, target *validator.ValidationErrors) bool {
	invalid, ok := err.(validator.ValidationErrors) //nolint:errorlint // Var returns the type itself
	if ok {
		*target = invalid
	}
	return ok
}

// Trim is strings.TrimSpace, for the text fields a service stores trimmed.
func Trim(value string) string { return strings.TrimSpace(value) }
