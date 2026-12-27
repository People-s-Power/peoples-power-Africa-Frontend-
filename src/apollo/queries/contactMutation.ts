import { gql } from "@apollo/client";

export const CREATE_CONTACT = gql`
  mutation CreateContact($input: CreateContactInput!) {
    createContact(input: $input) {
      _id
      firstName
      surname
      emailAddress
      phoneNumber
      nameOfOrganization
      residentialAddress
      dateOfBirth
      businessAddress
      author
    }
  }
`;

export const UPLOAD_CONTACTS_CSV = gql`
  mutation UploadContactsCSV($file: Upload!) {
    uploadContactsCSV(file: $file) {
      firstName
      surname
      emailAddress
      phoneNumber
      nameOfOrganization
      residentialAddress
      dateOfBirth
      businessAddress
      author
    }
  }
`;
