import gql from "graphql-tag"

export const CREATE_ORG = gql`
	mutation createOrg($CreateOrgInput: CreateOrgInput!) {
		createOrg(input: $CreateOrgInput) {
			name
			email
			phone
			website
			description
			_id
		}
	}
`

export const UPDATE_ORG = gql`
	mutation updateOrganization($UpdateInput: UpdateInput!) {
		updateOrganization(input: $UpdateInput) {
			name
			email
			phone
			website
			description
		}
	}
`

export const GET_ORGANIZATIONS = gql`
	query getUserOrganizations($ID: ID!) {
		getUserOrganizations(id: $ID) {
			_id
			image
			author
			name
			email
			description
			phone
			followers
			following
			operators {
				userId
				role
				status
				access
			}
			facebook
			linkedIn
			instagram
			twitter
			country
			city
			website
			__typename
		}
	}
`

export const GET_ORGANIZATION = gql`
	query getOrganzation($ID: ID!) {
		getOrganzation(id: $ID) {
			_id
			image
			coverImage
			author
			name
			slug
			email
			description
			phone
			followers
			following
			operators {
				role
				userId
				status
				access
				name
			}
			facebook
			linkedIn
			instagram
			twitter
			category
			subCategory
			country
			city
			website
			chatWidgetConfig {
				enabled
				primaryColor
				welcomeMessage
				headerTitle
				position
				allowAttachments
			}
			__typename
		}
	}
`

export const ADD_OPERATOR = gql`
	mutation addOperator($CreateOperator: CreateOperator!) {
		addOperator(input: $CreateOperator) {
			image
			operators {
				role
				userId
			}
		}
	}
`
export const DELETE_OPERATOR = gql`
	mutation deleteOperator($DeleteOperator: DeleteOperator!) {
		deleteOperator(input: $DeleteOperator) {
			image
			operators {
				role
				userId
			}
		}
	}
`
export const DELETE_ORG = gql`
	mutation deleteOrganization($id: ID!) {
		deleteOrganization(id: $id) {
			image
			_id
		}
	}
`
export const EDIT_OPERATOR = gql`
	mutation editOperator($CreateOperator: CreateOperator!) {
		editOperator(input: $CreateOperator) {
			image
			_id
			operators {
				userId
				role
			}
		}
	}
`
export const ACTIVITIES = gql`
	query getOrgActivities($page: Int!, $limit: Int!, $orgId: ID!){
    getOrgActivities(page: $page, limit: $limit, orgId: $orgId){
			activities{
				_id
				text
				createdAt
				activity_type
				item
				authorId{
					_id
					name
					image
				}
			}
		}
  }
`
