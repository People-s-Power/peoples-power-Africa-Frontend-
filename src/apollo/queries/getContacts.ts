import { gql } from "@apollo/client";

export const GET_CONTACTS = gql`
  query GetContacts($organizationId: ID!, $limit: Int = 250, $skip: Int = 0) {
    contacts(organizationId: $organizationId, limit: $limit, skip: $skip) {
      _id
      id
      firstName
      surname
      emailAddress
      phoneNumber
      nameOfOrganization
      organizationId
      residentialAddress
      location
      dateOfBirth
      businessAddress
      author
      authorId
      type
      crmContactId
      crmOpportunityId
      crmPipelineId
      crmOpportunityStatus
      tag
      customFields
    }
  }
`;

export const GET_CONTACT_PAGE = gql`
  query GetContactPage($organizationId: ID!, $limit: Int = 25, $skip: Int = 0, $search: String, $tag: String, $type: String, $authorId: ID) {
    contactPage(organizationId: $organizationId, limit: $limit, skip: $skip, search: $search, tag: $tag, type: $type, authorId: $authorId) {
      total
      limit
      skip
      hasMore
      items {
        _id
        id
        firstName
        surname
        emailAddress
        phoneNumber
        nameOfOrganization
        organizationId
        residentialAddress
        location
        dateOfBirth
        businessAddress
        author
        authorId
        type
        crmContactId
        crmOpportunityId
        crmPipelineId
        crmOpportunityStatus
        tag
        customFields
      }
    }
  }
`;
 
