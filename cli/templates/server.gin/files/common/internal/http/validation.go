package httpx

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"reflect"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"
)

var useJSONNames sync.Once

// registerJSONNames makes validation errors name fields by their json tag, as the
// request body does.
func registerJSONNames() {
	useJSONNames.Do(func() {
		engine, ok := binding.Validator.Engine().(*validator.Validate)
		if !ok {
			return
		}
		engine.RegisterTagNameFunc(func(field reflect.StructField) string {
			name := strings.SplitN(field.Tag.Get("json"), ",", 2)[0]
			if name == "-" {
				return ""
			}
			if name == "" {
				return field.Name
			}
			return name
		})
	})
}

// BindJSON decodes the request body into dst and validates it with its binding
// tags. Unknown fields, malformed JSON and a body over the limit are refused; every
// failure is an *Error (400 invalid_json, 413 payload_too_large, 422 validation_failed).
func BindJSON(c *gin.Context, dst any) error {
	registerJSONNames()
	if c.Request.Body == nil {
		return BadRequest("invalid_json", "The request body is not valid JSON.")
	}
	raw, err := io.ReadAll(c.Request.Body)
	if err != nil {
		return toError(err, false)
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		var unmarshal *json.UnmarshalTypeError
		if errors.As(err, &unmarshal) && unmarshal.Field != "" {
			return Validation(Details{unmarshal.Field: {"Has the wrong type; expected " + unmarshal.Type.String() + "."}})
		}
		if field, ok := strings.CutPrefix(err.Error(), "json: unknown field "); ok {
			return Validation(Details{strings.Trim(field, `"`): {"Is not a known field."}})
		}
		return BadRequest("invalid_json", "The request body is not valid JSON.")
	}
	if decoder.More() {
		return BadRequest("invalid_json", "The request body must be one JSON value.")
	}
	return Validate(dst)
}

// Validate checks a struct's binding tags; failures are 422 validation_failed.
func Validate(value any) error {
	registerJSONNames()
	if err := binding.Validator.ValidateStruct(value); err != nil {
		var invalid validator.ValidationErrors
		if errors.As(err, &invalid) {
			return Validation(validationDetails(invalid))
		}
		return Validation(Details{"body": {err.Error()}})
	}
	return nil
}

func validationDetails(errs validator.ValidationErrors) Details {
	details := Details{}
	for _, failure := range errs {
		field := failure.Field()
		details[field] = append(details[field], describe(failure))
	}
	return details
}

func describe(failure validator.FieldError) string {
	switch failure.Tag() {
	case "required":
		return "Is required."
	case "min":
		return "Must be at least " + failure.Param() + "."
	case "max":
		return "Must be at most " + failure.Param() + "."
	case "email":
		return "Must be a valid email address."
	case "uuid", "uuid4":
		return "Must be a UUID."
	case "oneof":
		return "Must be one of: " + failure.Param() + "."
	}
	return "Failed the " + failure.Tag() + " rule."
}
