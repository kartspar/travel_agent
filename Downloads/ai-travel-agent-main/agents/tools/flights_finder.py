import os
from typing import Optional
from ddgs import DDGS
from langchain.pydantic_v1 import BaseModel, Field
from langchain_core.tools import tool


class FlightsInput(BaseModel):
    departure_airport: Optional[str] = Field(description='Departure airport code (IATA)')
    arrival_airport: Optional[str] = Field(description='Arrival airport code (IATA)')
    outbound_date: Optional[str] = Field(description='Parameter defines the outbound date. The format is YYYY-MM-DD. e.g. 2024-06-22')
    return_date: Optional[str] = Field(description='Parameter defines the return date. The format is YYYY-MM-DD. e.g. 2024-06-28')
    adults: Optional[int] = Field(1, description='Parameter defines the number of adults. Default to 1.')
    children: Optional[int] = Field(0, description='Parameter defines the number of children. Default to 0.')
    infants_in_seat: Optional[int] = Field(0, description='Parameter defines the number of infants in seat. Default to 0.')
    infants_on_lap: Optional[int] = Field(0, description='Parameter defines the number of infants on lap. Default to 0.')


class FlightsInputSchema(BaseModel):
    params: FlightsInput


@tool(args_schema=FlightsInputSchema)
def flights_finder(params: FlightsInput):
    """
    Find flights using DuckDuckGo search.

    Returns:
        str: Flight search results as a string.
    """

    query = f"flights from {params.departure_airport or ''} to {params.arrival_airport or ''} on {params.outbound_date or ''}"
    if params.return_date:
        query += f" returning {params.return_date}"
    if params.adults > 1:
        query += f" for {params.adults} adults"
    # Add more parameters to the query as needed

    try:
        with DDGS() as ddgs:
            results = ddgs.text(query, max_results=5)
            if results:
                # Extract relevant information from the first few results
                flight_info = []
                for r in results:
                    flight_info.append(f"Title: {r['title']}\nLink: {r['href']}\nSnippet: {r['body']}\n---")
                return "\n".join(flight_info)
            else:
                return "No flight information found."
    except Exception as e:
        return f"Error during DuckDuckGo search: {e}"
