// Messages from schema rules ("Password must be at least 6 characters long") are
// meant for the user. Any other error stays in the server log.
export const getValidationMessage = (error) =>
	error.name === "ValidationError" ? Object.values(error.errors)[0]?.message : null;
