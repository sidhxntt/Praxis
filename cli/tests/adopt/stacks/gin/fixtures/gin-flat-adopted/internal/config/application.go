package config

// Application is what this API reads beside Praxis's settings.
type Application struct {
	// AdminName is the member who may add tools.
	AdminName string
}

// LoadApplication reads it. It is apart from Load, which tests call with an empty environment.
func LoadApplication(getenv Getenv) (Application, error) {
	r := newReader(getenv)
	application := Application{AdminName: r.Required("ADMIN_NAME")}
	return application, r.err
}
